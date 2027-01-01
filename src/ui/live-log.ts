import type { LogFilter, LogRow } from "../contract";

export interface LogView {
  rows: LogRow[];
  /** The first page follows the log. Whoever reads older queries keeps them where they are. */
  live: boolean;
  hasMore: boolean;
}

interface Options {
  load(input: LogFilter & { offset: number }): Promise<{ rows: LogRow[]; next: number | null }>;
  /** Whether a change would disturb somebody, for example in an open menu. Only `follow` asks. */
  isInUse(): boolean;
  render(view: LogView): void;
}

/** What makes a row the same one after the next load. Its hits can grow. */
export const keyOf = ({ at, device, domain, blocked, reasons }: LogRow) =>
  [at, device, domain, blocked, reasons].join(" ");

/** The log without its page: which rows are shown, and when new ones replace them. */
export function createLiveLog({ load, isInUse, render }: Options) {
  let filter: LogFilter = {};
  let rows: LogRow[] = [];
  let next: number | null = null;
  let live = true;
  let latest = 0;
  /** Somebody waits for an answer. `follow` must not overtake it. */
  let awaited = false;

  async function request(offset: number, isAwaited: boolean) {
    const id = ++latest;
    awaited = isAwaited;
    try {
      const page = await load({ ...filter, offset });
      // Otherwise a newer request has taken over, for example with another filter.
      return id === latest ? page : null;
    } finally {
      if (id === latest) awaited = false;
    }
  }

  function show(page: { rows: LogRow[]; next: number | null }, older: LogRow[] = []) {
    // New queries move the older ones, so the next page can repeat rows of this one.
    rows = [...new Map([...older, ...page.rows].map((row) => [keyOf(row), row])).values()];
    next = page.next;
    render({ rows, live, hasMore: next !== null });
  }

  return {
    /** Starts again with the newest rows. */
    async open(newFilter: LogFilter) {
      filter = newFilter;
      live = true;
      const page = await request(0, true);
      if (page) show(page);
    },
    /** Adds the next older rows and stops following. */
    async more() {
      if (next === null) return;
      const page = await request(next, true);
      if (!page) return;
      live = false;
      show(page, rows);
    },
    /** Looks for new rows. The page calls it again and again. */
    async follow() {
      if (!live || awaited || isInUse()) return;
      const page = await request(0, false);
      if (page && !isInUse()) show(page);
    },
  };
}
