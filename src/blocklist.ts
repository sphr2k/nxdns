import { findSum, mergeLists, parseList } from "./blocklist-text";
import { Cached } from "./cached";
import catalog from "./catalog.json";
import type { List, ListMeta, Settings } from "./contract";
import { withParents } from "./domain";
import type { WorkerEnv } from "./env";
import { readSettings, saveSettings } from "./settings";

/**
 * The lists of the catalog and the one blocklist that is built from the enabled ones. A selection is only saved after
 * its blocklist exists, so a query always finds it.
 */

type Source = (typeof catalog)[number];
type Meta = Record<string, ListMeta>;
type Download = { text: string; meta: ListMeta };

/** A list that is needed now cannot be downloaded. The message is for the user. */
export class DownloadError extends Error {}

const META_KEY = "lists-meta";
const BLOCKLIST_PREFIX = "blocklist:";
const listKey = (id: string) => `list:${id}`;
const sumOfBits = (lists: Source[]) => lists.reduce((sum, { bit }) => sum + bit, 0);
const pick = (ids: string[]) => catalog.filter(({ id }) => ids.includes(id));
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const readMeta = async (env: WorkerEnv): Promise<Meta> => (await env.STORE.get<Meta>(META_KEY, "json")) ?? {};

/** The whole catalog, with what is known about the last download. */
export async function readLists(env: WorkerEnv): Promise<List[]> {
  const meta = await readMeta(env);
  return catalog.map((list) => ({ ...list, meta: meta[list.id] ?? null }));
}

/** Only the file in use, as two of them would take much memory. */
let current: { sum: number; file: Cached<string | null> } | undefined;

function use(sum: number): Cached<string | null> {
  const file = new Cached((env) => env.STORE.get(BLOCKLIST_PREFIX + sum), 30 * 60_000);
  current = { sum, file };
  return file;
}

async function load(env: WorkerEnv, sum: number): Promise<string> {
  const file = current?.sum === sum ? current.file : use(sum);
  const text = await file.get(env).catch((error: unknown) => console.error("Blocklist", error));
  if (text != null) return text;
  // The file is missing. Names resolve unblocked, and the next query tries again.
  if (current?.file === file) current = undefined;
  return "";
}

/** The ids of all given lists that contain the name or a parent of it, and the most specific domain that matches. */
export async function findInLists(env: WorkerEnv, name: string, ids: string[]) {
  const enabled = sumOfBits(pick(ids));
  let sum = 0;
  let rule: string | null = null;
  const text = enabled ? await load(env, enabled) : "";
  for (const domain of withParents(name)) {
    const found = findSum(text, domain) & enabled;
    if (found) rule ??= domain;
    sum |= found;
  }
  return { reasons: catalog.filter(({ bit }) => sum & bit).map(({ id }) => id), rule };
}

async function download({ id, source, format }: Source): Promise<Download> {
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
async function store(env: WorkerEnv, lists: Source[], downloads: Download[], meta: Meta): Promise<void> {
  for (const { text, meta } of downloads) await env.STORE.put(listKey(meta.id), text);
  const sources: { bit: number; text: string }[] = [];
  for (const { id, bit } of lists) {
    // KV can still return the old text of a list that was just stored.
    const fresh = downloads.find((download) => download.meta.id === id)?.text;
    const text = fresh ?? (await env.STORE.get(listKey(id)));
    if (text) sources.push({ bit, text });
  }
  const sum = sumOfBits(lists);
  const text = mergeLists(sources);
  await env.STORE.put(BLOCKLIST_PREFIX + sum, text);
  use(sum).set(text);
  // Last: if the Worker dies before, the next run finds the same changes again.
  const changes = Object.fromEntries(downloads.map(({ meta }) => [meta.id, meta]));
  if (downloads.length) await env.STORE.put(META_KEY, JSON.stringify({ ...meta, ...changes }));
}

/** The keys of all blocklists. A `get` would load 9 MB, and KV remembers for a minute that a key was missing. */
const blocklistKeys = async (env: WorkerEnv): Promise<string[]> =>
  (await env.STORE.list({ prefix: BLOCKLIST_PREFIX })).keys.map(({ name }) => name);

/** Makes sure that queries with this selection find their blocklist. Downloads only lists that are new. */
async function prepare(env: WorkerEnv, lists: Source[]): Promise<void> {
  if (!lists.length) return;
  const meta = await readMeta(env);
  const downloads: Download[] = [];
  for (const list of lists.filter(({ id }) => !meta[id])) {
    try {
      downloads.push(await download(list));
    } catch (error) {
      throw new DownloadError(`${list.name} could not be downloaded: ${messageOf(error)}`);
    }
  }
  const exists = (await blocklistKeys(env)).includes(BLOCKLIST_PREFIX + sumOfBits(lists));
  if (downloads.length || !exists) await store(env, lists, downloads, meta);
}

/** Makes sure that the saved selection has its blocklist. The default one has none until the first device needs it. */
export const prepareBlocklist = async (env: WorkerEnv): Promise<void> =>
  prepare(env, pick((await readSettings(env)).lists));

/** Enables or disables a list. Returns null if the catalog does not contain it. */
export async function switchList(env: WorkerEnv, id: string, enabled: boolean): Promise<Settings | null> {
  if (!catalog.some((list) => list.id === id)) return null;
  const settings = await readSettings(env);
  const lists = catalog.filter((list) => (list.id === id ? enabled : settings.lists.includes(list.id)));
  await prepare(env, lists);
  return saveSettings(env, { ...settings, lists: lists.map((list) => list.id) });
}

/** Downloads the enabled lists. A list that fails keeps its last good state. */
export async function refreshLists(env: WorkerEnv) {
  const lists = pick((await readSettings(env)).lists);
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
  const key = BLOCKLIST_PREFIX + sumOfBits(lists);
  const stored = await blocklistKeys(env);
  if (lists.length && (downloads.length || !stored.includes(key))) await store(env, lists, downloads, meta);
  // Those of other selections are old now. `prepare` would take them for current.
  for (const other of stored) if (other !== key) await env.STORE.delete(other);
  return { updated: downloads.map(({ meta }) => meta.id), unchanged, failed };
}
