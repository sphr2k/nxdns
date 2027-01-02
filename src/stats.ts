import type { LogFilter, Summary } from "./contract";
import type { WorkerEnv } from "./env";
import { rootDomain } from "./root-domain";

/**
 * The log of all queries, in Workers Analytics Engine. Cloudflare deletes it after three months. Columns:
 * index1 device, blob1 domain, blob2 reasons with commas between them, double1 is 1 for a blocked query.
 * The dataset is older than the name of this project.
 */
const TABLE = 'events.analyticsEngine."adblock_dns"';

export interface LoggedQuery {
  device: string;
  domain: string;
  blocked: boolean;
  /** Ids of the lists, or "allowlist" or "denylist". Empty if nothing matches. */
  reasons: string[];
}

export function record(env: WorkerEnv, query: LoggedQuery): void {
  env.QUERIES.writeDataPoint({
    indexes: [query.device],
    blobs: [query.domain, query.reasons.join(",")],
    doubles: [query.blocked ? 1 : 0],
  });
}

const splitReasons = (value: unknown) => String(value).split(",").filter(Boolean);

/** How many rows a card of the dashboard shows. */
const TOP = 6;

/** Large integers arrive as strings. */
async function select(env: WorkerEnv, query: string, params: Record<string, string | number> = {}) {
  return (await env.ANALYTICS.query<Record<string, string | number>>({ query, params })).data;
}

/** One row per device name, including devices outside the overview's top six. */
export async function deviceActivity(env: WorkerEnv) {
  const rows = await select(
    env,
    `SELECT index1, COUNT(*) AS total, SUM(double1) AS blocked FROM ${TABLE}
     WHERE timestamp >= NOW() - INTERVAL '24' HOUR GROUP BY index1`,
  );
  return rows.map(({ index1, total, blocked }) => ({
    name: String(index1),
    total: Number(total),
    blocked: Number(blocked),
  }));
}

export async function summary(env: WorkerEnv, hours: number, device?: string): Promise<Summary> {
  const where = `WHERE timestamp >= NOW() - INTERVAL '${hours}' HOUR${device ? " AND index1 = $device" : ""}`;
  const count = async (group: string, order: string) =>
    (
      await select(
        env,
        `SELECT ${group}, COUNT(*) AS total, SUM(double1) AS blocked FROM ${TABLE} ${where}
         GROUP BY ${group.replace(/^.* AS /, "")} ORDER BY ${order} LIMIT 2500`,
        device ? { device } : {},
      )
    ).map((row) => ({ ...row, total: Number(row.total), blocked: Number(row.blocked) }) as Counted);

  const [series, domains, sources] = await Promise.all([
    count("toUnixTimestamp(toStartOfHour(timestamp)) AS time", "time"),
    count("blob1", "total DESC"),
    count("index1, blob2", "total DESC"),
  ]);
  return {
    series: series.map(({ time, total, blocked }) => ({ hour: Number(time) / 3600, total, blocked })),
    devices: topSums(sources.map(({ index1, total }) => [String(index1), total])),
    allowed: topSums(domains.map(({ blob1, total, blocked }) => [String(blob1), total - blocked])),
    blocked: topSums(domains.map(({ blob1, blocked }) => [String(blob1), blocked])),
    // A query counts for every list that contains its domain.
    reasons: topSums(sources.flatMap(({ blob2, blocked }) => splitReasons(blob2).map((reason) => [reason, blocked]))),
    roots: topSums(domains.map(({ blob1, total }) => [rootDomain(String(blob1)), total])),
  };
}

type Counted = Record<string, string | number> & { total: number; blocked: number };

/** Adds up the hits of equal names. */
function topSums(pairs: [name: string, hits: number][]) {
  const sums = new Map<string, number>();
  for (const [name, hits] of pairs) sums.set(name, (sums.get(name) ?? 0) + hits);
  return [...sums]
    .map(([name, hits]) => ({ name, hits }))
    .filter(({ hits }) => hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, TOP);
}

const LOG_PAGE = 100;
const MAX_OFFSET = 10_000;

/** The last queries, 100 at a time. Devices ask for several record types at once, so equal ones within a minute are one row. */
export async function logPage(env: WorkerEnv, options: LogFilter & { offset: number }) {
  const where = ["timestamp >= NOW() - INTERVAL '30' DAY"];
  const params: Record<string, string> = {};
  if (options.blocked !== undefined) where.push(`double1 = ${options.blocked ? 1 : 0}`);
  if (options.device) {
    where.push("index1 = $device");
    params.device = options.device;
  }
  if (options.search) {
    where.push("blob1 LIKE $search");
    params.search = `%${options.search.toLowerCase().replace(/[%_\\]/g, "")}%`;
  }
  // Cloudflare rejects aliases of columns as soon as there is a second sort key.
  const data = await select(
    env,
    `SELECT toUnixTimestamp(toStartOfMinute(timestamp)) AS minute, index1, blob1, blob2, double1, COUNT(*) AS hits
     FROM ${TABLE} WHERE ${where.join(" AND ")}
     GROUP BY minute, index1, blob1, blob2, double1 ORDER BY minute DESC, blob1, index1, blob2, double1
     LIMIT ${LOG_PAGE} OFFSET ${options.offset}`,
    params,
  );
  const rows = data.map((r) => ({
    at: Number(r.minute) * 1000,
    device: String(r.index1),
    domain: String(r.blob1),
    reasons: splitReasons(r.blob2),
    blocked: Number(r.double1) === 1,
    hits: Number(r.hits),
  }));
  const next = options.offset + LOG_PAGE;
  return { rows, next: rows.length === LOG_PAGE && next <= MAX_OFFSET ? next : null };
}
