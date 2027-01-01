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

export async function summary(env: WorkerEnv, hours: number, device?: string) {
  const where = `WHERE timestamp >= NOW() - INTERVAL '${hours}' HOUR${device ? " AND index1 = $device" : ""}`;
  const params: Record<string, string> = device ? { device } : {};
  /** The most frequent values of a column among the blocked (1) or allowed (0) queries. */
  const top = async (column: string, blocked: 0 | 1, limit = TOP) => {
    const rows = await select(
      env,
      `SELECT ${column} AS name, COUNT(*) AS hits FROM ${TABLE} ${where} AND double1 = ${blocked}
       GROUP BY name ORDER BY hits DESC LIMIT ${limit}`,
      params,
    );
    return rows.map(({ name, hits }) => ({ name: String(name), hits: Number(hits) }));
  };
  const counts = async (group: string, order: string) =>
    (
      await select(
        env,
        `SELECT ${group} AS name, COUNT(*) AS total, SUM(double1) AS blocked FROM ${TABLE} ${where}
         GROUP BY name ORDER BY ${order} LIMIT 2500`,
        params,
      )
    ).map((r) => ({ name: r.name, total: Number(r.total), blocked: Number(r.blocked) }));

  const [series, devices, domains, allowed, blocked, reasons] = await Promise.all([
    counts("toUnixTimestamp(toStartOfHour(timestamp))", "name"),
    counts("index1", "total DESC"),
    counts("blob1", "total DESC"),
    top("blob1", 0),
    top("blob1", 1),
    top("blob2", 1, 2500),
  ]);
  return {
    series: series.map(({ name, ...rest }) => ({ hour: Number(name) / 3600, ...rest })),
    devices: devices.map(({ name, total }) => ({ name: String(name), hits: total })),
    allowed,
    blocked,
    // A query counts for every list that contains its domain.
    reasons: topSums(reasons.flatMap(({ name, hits }) => splitReasons(name).map((reason) => [reason, hits]))),
    roots: topSums(domains.map(({ name, total }) => [rootDomain(String(name)), total])),
  };
}

/** Adds up the hits of equal names. */
function topSums(pairs: [name: string, hits: number][]) {
  const sums = new Map<string, number>();
  for (const [name, hits] of pairs) sums.set(name, (sums.get(name) ?? 0) + hits);
  return [...sums]
    .map(([name, hits]) => ({ name, hits }))
    .sort((a, b) => b.hits - a.hits)
    .slice(0, TOP);
}

export const LOG_PAGE = 100;

/** The last queries. Devices ask for several record types at once, so equal ones within a minute are one row. */
export async function recentLogs(
  env: WorkerEnv,
  options: { blocked?: boolean; search?: string; device?: string; offset: number },
) {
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
  const rows = await select(
    env,
    `SELECT toUnixTimestamp(toStartOfMinute(timestamp)) AS minute, index1, blob1, blob2, double1, COUNT(*) AS hits
     FROM ${TABLE} WHERE ${where.join(" AND ")}
     GROUP BY minute, index1, blob1, blob2, double1 ORDER BY minute DESC, blob1, index1, blob2, double1
     LIMIT ${LOG_PAGE} OFFSET ${options.offset}`,
    params,
  );
  return rows.map((r) => ({
    at: Number(r.minute) * 1000,
    device: r.index1,
    domain: r.blob1,
    reasons: splitReasons(r.blob2),
    blocked: Number(r.double1) === 1,
    hits: Number(r.hits),
  }));
}
