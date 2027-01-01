import { expect, test } from "vitest";
import { startWorker } from "./helpers";

interface Query {
  query: string;
  params: Record<string, unknown>;
}

/** A Worker whose analytics answer with these rows. */
async function startWithRows(rows: (query: string) => Record<string, string | number>[]) {
  const queries: Query[] = [];
  const query = async (query: Query) => (queries.push(query), { data: rows(query.query) });
  const worker = await startWorker({ ANALYTICS: { query } } as object);
  const get = async (path: string) => (await worker.api("GET", path)).json<any>();
  return { get, queries };
}

test("a row with several reasons counts for each of them", async () => {
  const { get, queries } = await startWithRows((query) => {
    if (query.includes("blob2 AS name")) {
      return [
        { name: "hagezi-pro,oisd-big", hits: "5" },
        { name: "oisd-big", hits: 2 },
        { name: "denylist", hits: 1 },
      ];
    }
    if (query.includes("toStartOfHour")) return [{ name: "7200", total: "9", blocked: 8 }];
    if (query.includes("SELECT blob1 AS name, COUNT(*) AS total")) {
      return [
        { name: "a.example.com", total: 4, blocked: 0 },
        { name: "b.example.com", total: 3, blocked: 3 },
      ];
    }
    return [];
  });
  const stats = await get("stats?hours=48&device=phone");
  expect(stats.reasons).toEqual([
    { name: "oisd-big", hits: 7 },
    { name: "hagezi-pro", hits: 5 },
    { name: "denylist", hits: 1 },
  ]);
  expect(stats.series).toEqual([{ hour: 2, total: 9, blocked: 8 }]);
  expect(stats.roots).toEqual([{ name: "example.com", hits: 7 }]);
  expect(queries.every(({ query, params }) => query.includes("'48' HOUR") && params.device === "phone")).toBe(true);
});

test.each([
  ["", 24],
  ["?hours=x", 24],
  ["?hours=0", 1],
  ["?hours=9999", 2160],
  ["?hours=5' OR 1", 5],
])("stats%s covers %i hours", async (search, hours) => {
  const { get, queries } = await startWithRows(() => []);
  await get(`stats${search}`);
  expect(queries[0]?.query).toContain(`INTERVAL '${hours}' HOUR`);
});

test("the log", async () => {
  const row = { minute: "60", index1: "phone", blob1: "ads.com", blob2: "hagezi-pro,oisd-big", double1: 1, hits: "3" };
  const { get, queries } = await startWithRows(() => [row]);
  expect(await get("logs?status=blocked&q=ADS%25&device=phone&offset=100")).toEqual([
    { at: 60_000, device: "phone", domain: "ads.com", reasons: ["hagezi-pro", "oisd-big"], blocked: true, hits: 3 },
  ]);
  expect(queries[0]?.params).toEqual({ device: "phone", search: "%ads%" });
  expect(queries[0]?.query).toMatch(/double1 = 1[^]*OFFSET 100$/);
  await get("logs?status=allowed&offset=99999");
  expect(queries[1]?.query).toMatch(/double1 = 0[^]*OFFSET 10000$/);
  await get("logs?status=&q=&device=&offset=-1");
  expect(queries[2]?.query).not.toMatch(/double1 = |index1 = |LIKE/);
  expect(queries[2]?.query).toMatch(/OFFSET 0$/);
});
