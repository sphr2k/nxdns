import { expect, test } from "vitest";
import type { LogRow } from "../../src/contract";
import { createLiveLog, type LogView } from "../../src/ui/live-log";

const row = (domain: string, hits = 1): LogRow => ({
  at: 0,
  device: "phone",
  domain,
  reasons: [],
  blocked: false,
  hits,
});

/** A log whose answers the test gives by hand, in any order. */
function start() {
  const requests: { input: object; answer(domains: string[], next?: number | null): Promise<void>; fail(): void }[] =
    [];
  const views: LogView[] = [];
  const page = { inUse: false };
  const log = createLiveLog({
    load: (input) =>
      new Promise((resolve, reject) => {
        requests.push({
          input,
          answer: async (domains, next = null) => {
            resolve({ rows: domains.map((domain) => row(domain)), next });
            await new Promise((done) => setTimeout(done));
          },
          fail: () => reject(new Error("offline")),
        });
      }),
    isInUse: () => page.inUse,
    render: (view) => void views.push(view),
  });
  const shown = () => {
    const view = views.at(-1);
    return view && { ...view, rows: view.rows.map(({ domain }) => domain) };
  };
  return { log, page, requests, views, shown };
}

test("the first page follows with its filter", async () => {
  const { log, requests, shown } = start();
  void log.open({ search: "a" });
  await requests[0]!.answer(["a1"], 100);
  expect(shown()).toEqual({ rows: ["a1"], live: true, hasMore: true });
  void log.follow();
  await requests[1]!.answer(["a2", "a1"], 100);
  expect(shown()).toEqual({ rows: ["a2", "a1"], live: true, hasMore: true });
  expect(requests.map(({ input }) => input)).toEqual([
    { search: "a", offset: 0 },
    { search: "a", offset: 0 },
  ]);
});

test("older rows stop it, without repeating any, and opening starts it again", async () => {
  const { log, requests, shown } = start();
  void log.open({});
  await requests[0]!.answer(["c", "b"], 2);
  void log.more();
  expect(requests[1]!.input).toEqual({ offset: 2 });
  await requests[1]!.answer(["b", "a"]);
  expect(shown()).toEqual({ rows: ["c", "b", "a"], live: false, hasMore: false });
  await log.follow();
  await log.more();
  expect(requests).toHaveLength(2);
  void log.open({});
  await requests[2]!.answer(["d"]);
  expect(shown()).toEqual({ rows: ["d"], live: true, hasMore: false });
});

test("a late answer to an old filter is dropped", async () => {
  const { log, requests, shown, views } = start();
  void log.open({ search: "old" });
  void log.open({ search: "new" });
  await requests[1]!.answer(["new"]);
  await requests[0]!.answer(["old"]);
  expect(shown()?.rows).toEqual(["new"]);
  expect(views).toHaveLength(1);
});

test("following does not overtake somebody who waits", async () => {
  const { log, requests, shown } = start();
  void log.open({});
  await log.follow();
  expect(requests).toHaveLength(1);
  await requests[0]!.answer(["b"], 1);
  // Here the click comes while new rows are on their way.
  void log.follow();
  void log.more();
  await requests[1]!.answer(["c", "b"], 1);
  await requests[2]!.answer(["a"]);
  expect(shown()).toEqual({ rows: ["b", "a"], live: false, hasMore: false });
});

test("nothing changes under somebody's hands", async () => {
  const { log, page, requests, views } = start();
  void log.open({});
  await requests[0]!.answer(["a"]);
  void log.follow();
  page.inUse = true;
  await requests[1]!.answer(["b", "a"]);
  await log.follow();
  expect(requests).toHaveLength(2);
  expect(views).toHaveLength(1);
});

test("after a failure, the next round works again", async () => {
  const { log, requests, shown } = start();
  const opened = log.open({ search: "a" });
  requests[0]!.fail();
  await expect(opened).rejects.toThrow("offline");
  expect(shown()).toBeUndefined();
  void log.follow();
  expect(requests[1]!.input).toEqual({ search: "a", offset: 0 });
  await requests[1]!.answer(["a"]);
  expect(shown()?.rows).toEqual(["a"]);
});
