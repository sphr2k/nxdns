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
  const { api } = await startWorker({ ANALYTICS: { query } } as object);
  return { log: api.history, queries };
}

test("a summary", async () => {
  const { log, queries } = await startWithRows((query) => {
    if (query.includes("toStartOfHour")) return [{ time: "7200", total: "9", blocked: 8 }];
    if (query.includes("index1, blob2")) {
      return [
        { index1: "phone", blob2: "hagezi-pro,oisd-big", total: "5", blocked: "5" },
        { index1: "phone", blob2: "", total: 3, blocked: 0 },
        { index1: "mac", blob2: "oisd-big", total: 2, blocked: 2 },
        { index1: "mac", blob2: "allowlist", total: 1, blocked: 0 },
      ];
    }
    return [
      { blob1: "a.example.com", total: 4, blocked: 1 },
      { blob1: "b.example.com", total: 3, blocked: 3 },
    ];
  });
  expect(await log.summary({ hours: 48, device: "phone" })).toEqual({
    series: [{ hour: 2, total: 9, blocked: 8 }],
    devices: [
      { name: "phone", hits: 8 },
      { name: "mac", hits: 3 },
    ],
    allowed: [{ name: "a.example.com", hits: 3 }],
    blocked: [
      { name: "b.example.com", hits: 3 },
      { name: "a.example.com", hits: 1 },
    ],
    // A row with several reasons counts for each of them.
    reasons: [
      { name: "oisd-big", hits: 7 },
      { name: "hagezi-pro", hits: 5 },
    ],
    roots: [{ name: "example.com", hits: 7 }],
  });
  expect(queries).toHaveLength(3);
  expect(queries.every(({ query, params }) => query.includes("'48' HOUR") && params.device === "phone")).toBe(true);
});

test.each([0, 2161, 1.5, "5' OR 1"])("no summary of %s hours", async (hours) => {
  const { log, queries } = await startWithRows(() => []);
  await expect(log.summary({ hours: hours as number })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(queries).toEqual([]);
});

test("the log", async () => {
  const row = { minute: "60", index1: "phone", blob1: "ads.com", blob2: "hagezi-pro,oisd-big", double1: 1, hits: "3" };
  let rows = 1;
  const { log, queries } = await startWithRows(() => Array.from({ length: rows }, () => row));
  expect(await log.page({ blocked: true, search: "ADS%", device: "phone", offset: 100 })).toEqual({
    rows: [
      { at: 60_000, device: "phone", domain: "ads.com", reasons: ["hagezi-pro", "oisd-big"], blocked: true, hits: 3 },
    ],
    next: null,
  });
  expect(queries[0]?.params).toEqual({ device: "phone", search: "%ads%" });
  expect(queries[0]?.query).toMatch(/double1 = 1[^]*OFFSET 100$/);
  await log.page({ blocked: false });
  expect(queries[1]?.query).toMatch(/double1 = 0[^]*OFFSET 0$/);
  await log.page({ search: "", device: "" });
  expect(queries[2]?.query).not.toMatch(/double1 = |index1 = |LIKE/);
  rows = 100;
  expect((await log.page({})).next).toBe(100);
  // Nothing behind the last offset that the contract allows.
  expect((await log.page({ offset: 10_000 })).next).toBeNull();
});

test("device activity uses a single 24-hour query without a top-six cutoff", async () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({ index1: "phone-" + i, total: "18", blocked: "2" }));
  const { log, queries } = await startWithRows(() => rows);
  const activity = await log.deviceActivity();
  expect(activity).toHaveLength(8);
  expect(activity[7]).toEqual({ name: "phone-7", total: 18, blocked: 2 });
  expect(queries).toHaveLength(1);
  expect(queries[0]?.query).toContain("INTERVAL '24' HOUR GROUP BY index1");
});
