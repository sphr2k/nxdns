import { Cached } from "./cached";
import catalog from "./catalog.json";
import { toDomain } from "./domain";
import type { WorkerEnv } from "./env";

export const UPSTREAMS = {
  cloudflare: "https://cloudflare-dns.com/dns-query",
  google: "https://dns.google/dns-query",
  quad9: "https://dns.quad9.net/dns-query",
  adguard: "https://unfiltered.adguard-dns.com/dns-query",
};

export interface Settings {
  /** Ids in catalog order. */
  lists: string[];
  allow: string[];
  deny: string[];
  blockMode: "null-ip" | "nxdomain";
  upstream: keyof typeof UPSTREAMS;
}

const STORE_KEY = "settings";
const MAX_DOMAINS = 5000;

function cleanDomains(value: unknown): string[] {
  const domains = Array.isArray(value) ? value.map(toDomain).filter((domain) => domain !== null) : [];
  // Cut before sorting: at the limit, a new domain drops out and not an old one.
  return [...new Set(domains)].slice(0, MAX_DOMAINS).sort();
}

export function cleanSettings(raw: Record<string, unknown>): Settings {
  const { lists, allow, deny, blockMode, upstream } = raw;
  return {
    lists: catalog
      .filter((list) => (Array.isArray(lists) ? lists.includes(list.id) : list.default))
      .map(({ id }) => id),
    allow: cleanDomains(allow),
    deny: cleanDomains(deny),
    blockMode: blockMode === "nxdomain" ? "nxdomain" : "null-ip",
    upstream:
      typeof upstream === "string" && Object.hasOwn(UPSTREAMS, upstream)
        ? (upstream as Settings["upstream"])
        : "cloudflare",
  };
}

export const readSettings = async (env: WorkerEnv): Promise<Settings> =>
  cleanSettings((await env.STORE.get<Record<string, unknown>>(STORE_KEY, "json")) ?? {});

const cached = new Cached(readSettings, 15_000);

/** For queries. At most 15 seconds old. */
export const currentSettings = (env: WorkerEnv): Promise<Settings> => cached.get(env);

export async function saveSettings(env: WorkerEnv, settings: Settings): Promise<void> {
  await env.STORE.put(STORE_KEY, JSON.stringify(settings));
  cached.set(settings);
}
