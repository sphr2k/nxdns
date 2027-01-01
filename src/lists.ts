import { BLOCKLIST_PREFIX, sumOfBits, useBlocklist } from "./blocklist";
import catalog from "./catalog.json";
import { isDomain, withParents } from "./domain";
import type { WorkerEnv } from "./env";
import { HttpError } from "./http";

type List = (typeof catalog)[number];

export interface ListMeta {
  id: string;
  count: number;
  bytes: number;
  /** The first 16 hex digits of the SHA-256 of the stored text. */
  version: string;
  updatedAt: string;
}
type Meta = Record<string, ListMeta>;

interface Download {
  text: string;
  meta: ListMeta;
}

const META_KEY = "lists-meta";
const listKey = (id: string) => `list:${id}`;

export const readMeta = async (env: WorkerEnv): Promise<Meta> => (await env.STORE.get<Meta>(META_KEY, "json")) ?? {};

function* linesOf(text: string): Generator<string, undefined> {
  for (let start = 0; start < text.length;) {
    const newline = text.indexOf("\n", start);
    const end = newline < 0 ? text.length : newline;
    if (end > start) yield text.slice(start, end);
    start = end + 1;
  }
}

const HOSTS_RE = /^(?:0\.0\.0\.0|127\.0\.0\.1)\s+(\S+)$/;
const LOCAL_RE = /\.local(?:host|domain)?$/;

/** The domains of a downloaded list, sorted, without those that a parent in the same list covers. */
export function parseList(text: string, format: string): string[] {
  const domains = new Set<string>();
  for (const line of linesOf(text)) {
    const entry = line.replace(/#.*/, "").trim().toLowerCase();
    const domain = format === "hosts" ? HOSTS_RE.exec(entry)?.[1] : entry.replace(/^\*\./, "");
    if (domain && isDomain(domain) && !LOCAL_RE.test(domain)) domains.add(domain);
  }
  const isCovered = (domain: string) =>
    withParents(domain)
      .drop(1)
      .some((parent) => domains.has(parent));
  return [...domains].filter((domain) => !isCovered(domain)).sort();
}

/** Merges sorted lists into the text that `findSum` searches. */
export function mergeLists(lists: { bit: number; text: string }[]): string {
  const sources = lists.map(({ bit, text }) => {
    const lines = linesOf(text);
    return { bit, lines, domain: lines.next().value };
  });
  const chunks: string[] = [];
  let lines: string[] = [];
  for (;;) {
    let first: string | undefined;
    for (const { domain } of sources) {
      if (domain !== undefined && (first === undefined || domain < first)) first = domain;
    }
    if (first === undefined) break;
    let sum = 0;
    for (const source of sources) {
      if (source.domain !== first) continue;
      sum += source.bit;
      source.domain = source.lines.next().value;
    }
    lines.push(`${first}\t${sum}`);
    // Joined early, so that the lines do not pile up in memory.
    if (lines.length === 4096) {
      chunks.push(lines.join("\n"));
      lines = [];
    }
  }
  if (lines.length) chunks.push(lines.join("\n"));
  return chunks.join("\n");
}

async function download({ id, source, format }: List): Promise<Download> {
  const response = await fetch(source);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const domains = parseList(await response.text(), format);
  if (!domains.length) throw new Error("The download contains no domains");
  const text = domains.join("\n");
  const bytes = new TextEncoder().encode(text);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).toHex();
  const updatedAt = new Date().toISOString();
  return { text, meta: { id, count: domains.length, bytes: bytes.length, version: hash.slice(0, 16), updatedAt } };
}

/** Stores new lists and builds the blocklist of all enabled ones. */
async function store(env: WorkerEnv, lists: List[], downloads: Download[], meta: Meta): Promise<void> {
  for (const { text, meta } of downloads) await env.STORE.put(listKey(meta.id), text);
  const sources: { bit: number; text: string }[] = [];
  for (const { id, bit } of lists) {
    // KV can still return the old text of a list that was just stored.
    const fresh = downloads.find((download) => download.meta.id === id)?.text;
    const text = fresh ?? (await env.STORE.get(listKey(id)));
    if (text) sources.push({ bit, text });
  }
  const sum = sumOfBits(lists.map(({ id }) => id));
  const text = mergeLists(sources);
  await env.STORE.put(BLOCKLIST_PREFIX + sum, text);
  useBlocklist(sum, text);
  // Last: if the Worker dies before, the next run finds the same changes again.
  const changes = Object.fromEntries(downloads.map(({ meta }) => [meta.id, meta]));
  if (downloads.length) await env.STORE.put(META_KEY, JSON.stringify({ ...meta, ...changes }));
}

/** The keys of all blocklists. A `get` would load 9 MB, and KV remembers for a minute that a key was missing. */
const blocklistKeys = async (env: WorkerEnv): Promise<string[]> =>
  (await env.STORE.list({ prefix: BLOCKLIST_PREFIX })).keys.map(({ name }) => name);

const enabledLists = (ids: string[]) => catalog.filter(({ id }) => ids.includes(id));
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Makes sure that queries with this selection find their blocklist. Downloads only lists that are new. */
export async function prepareLists(env: WorkerEnv, ids: string[]): Promise<void> {
  const lists = enabledLists(ids);
  if (!lists.length) return;
  const meta = await readMeta(env);
  const downloads: Download[] = [];
  for (const list of lists.filter(({ id }) => !meta[id])) {
    try {
      downloads.push(await download(list));
    } catch (error) {
      throw new HttpError(502, `${list.name} could not be downloaded: ${messageOf(error)}`);
    }
  }
  const exists = (await blocklistKeys(env)).includes(BLOCKLIST_PREFIX + sumOfBits(ids));
  if (downloads.length || !exists) await store(env, lists, downloads, meta);
}

/** Downloads the enabled lists. A list that fails keeps its last good state. */
export async function refreshLists(env: WorkerEnv, ids: string[]) {
  const lists = enabledLists(ids);
  const meta = await readMeta(env);
  const downloads: Download[] = [];
  const unchanged: string[] = [];
  const failed: { id: string; error: string }[] = [];
  for (const list of lists) {
    const old = meta[list.id];
    try {
      const next = await download(list);
      if (old?.version === next.meta.version) unchanged.push(list.id);
      else if (old && next.meta.count <= old.count / 2) {
        throw new Error(`Only ${next.meta.count} domains, there were ${old.count}`);
      } else downloads.push(next);
    } catch (error) {
      failed.push({ id: list.id, error: messageOf(error) });
    }
  }
  const key = BLOCKLIST_PREFIX + sumOfBits(ids);
  const stored = await blocklistKeys(env);
  if (lists.length && (downloads.length || !stored.includes(key))) await store(env, lists, downloads, meta);
  // Those of other selections are old now. `prepareLists` would take them for current.
  for (const other of stored) if (other !== key) await env.STORE.delete(other);
  return { updated: downloads.map(({ meta }) => meta.id), unchanged, failed };
}
