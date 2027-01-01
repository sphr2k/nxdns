import { Cached } from "./cached";
import catalog from "./catalog.json";
import type { Settings } from "./contract";
import { toDomain } from "./domain";
import type { WorkerEnv } from "./env";
import { z } from "zod";

export const UPSTREAMS: Record<Settings["upstream"], string> = {
  cloudflare: "https://cloudflare-dns.com/dns-query",
  google: "https://dns.google/dns-query",
  quad9: "https://dns.quad9.net/dns-query",
  adguard: "https://unfiltered.adguard-dns.com/dns-query",
};

const STORE_KEY = "settings";
const MAX_DOMAINS = 5000;

/** Lists that are not in the catalog. They are enabled as long as they exist. */
const ownLists = z.array(z.object({ id: z.string(), bit: z.number(), name: z.string(), source: z.string() }));
export type OwnList = z.infer<typeof ownLists>[number];
/** The contract does not know the own lists here, because it returns them with the catalog. */
export type StoredSettings = Settings & { own: OwnList[] };

function cleanDomains(value: unknown): string[] {
  const domains = Array.isArray(value) ? value.map(toDomain).filter((domain) => domain !== null) : [];
  return [...new Set(domains)].sort();
}

/** Nothing else checks what KV holds. */
function cleanSettings(raw: Record<string, unknown>): StoredSettings {
  const { lists, own, allow, deny, blockMode, upstream } = raw;
  return {
    lists: catalog
      .filter((list) => (Array.isArray(lists) ? lists.includes(list.id) : list.default))
      .map(({ id }) => id),
    own: ownLists.catch([]).parse(own),
    allow: cleanDomains(allow),
    deny: cleanDomains(deny),
    blockMode: blockMode === "nxdomain" ? "nxdomain" : "null-ip",
    upstream:
      typeof upstream === "string" && Object.hasOwn(UPSTREAMS, upstream)
        ? (upstream as Settings["upstream"])
        : "cloudflare",
  };
}

export const readSettings = async (env: WorkerEnv): Promise<StoredSettings> =>
  cleanSettings((await env.STORE.get<Record<string, unknown>>(STORE_KEY, "json")) ?? {});

const cached = new Cached(readSettings, 15_000);

/** For queries. At most 15 seconds old. */
export const currentSettings = (env: WorkerEnv): Promise<StoredSettings> => cached.get(env);

export async function saveSettings(env: WorkerEnv, settings: StoredSettings): Promise<StoredSettings> {
  await env.STORE.put(STORE_KEY, JSON.stringify(settings));
  cached.set(settings);
  return settings;
}

/** Puts a domain on one list and takes it off the other, or off both. Returns null if the list is full. */
export async function setRule(env: WorkerEnv, domain: string, kind: null): Promise<StoredSettings>;
export async function setRule(
  env: WorkerEnv,
  domain: string,
  kind: "allow" | "deny" | null,
): Promise<StoredSettings | null>;
export async function setRule(env: WorkerEnv, domain: string, kind: "allow" | "deny" | null) {
  const settings = await readSettings(env);
  const without = (domains: string[]) => domains.filter((other) => other !== domain);
  const next = { ...settings, allow: without(settings.allow), deny: without(settings.deny) };
  if (kind) {
    if (next[kind].length >= MAX_DOMAINS) return null;
    next[kind] = [...next[kind], domain].sort();
  }
  return saveSettings(env, next);
}
