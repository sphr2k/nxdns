import { findSum, mergeLists, parseList } from "./blocklist-text";
import { Cached } from "./cached";
import catalog from "./catalog.json";
import type { List, ListMeta } from "./contract";
import { withParents } from "./domain";
import type { WorkerEnv } from "./env";
import { type OwnList, readSettings, saveSettings, type StoredSettings } from "./settings";

/**
 * The lists of the catalog, the own ones, and the one blocklist that is built from all enabled ones. A selection is only saved after
 * its blocklist exists, so a query always finds it.
 */

type Meta = Record<string, ListMeta>;
type Download = { text: string; meta: ListMeta };

/** The blocklist cannot be built, for example because a download fails. The message is for the user. */
export class DownloadError extends Error {}

const META_KEY = "lists-meta";
const BLOCKLIST_PREFIX = "blocklist:";
const listKey = (id: string) => `list:${id}`;
const sumOfBits = (lists: OwnList[]) => lists.reduce((sum, { bit }) => sum + bit, 0);
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** What the blocklist is built from. An own list has the same fields as one of the catalog. */
const enabledLists = ({ lists, own }: StoredSettings): OwnList[] => [
  ...catalog.filter(({ id }) => lists.includes(id)),
  ...own,
];

const readMeta = async (env: WorkerEnv): Promise<Meta> => (await env.STORE.get<Meta>(META_KEY, "json")) ?? {};

/** The whole catalog and the own lists, with what is known about the last download. */
export async function readLists(env: WorkerEnv): Promise<List[]> {
  const { own } = await readSettings(env);
  const meta = await readMeta(env);
  const ownLists = own.map(({ id, name, source }) => ({ id, name, description: "", website: source, own: true }));
  return [...catalog.map((list) => ({ ...list, own: false })), ...ownLists].map((list) => ({
    ...list,
    meta: meta[list.id] ?? null,
  }));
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

/** The ids of all enabled lists that contain the name or a parent of it, and the most specific domain that matches. */
export async function findInLists(env: WorkerEnv, name: string, settings: StoredSettings) {
  const lists = enabledLists(settings);
  const enabled = sumOfBits(lists);
  let sum = 0;
  let rule: string | null = null;
  const text = enabled ? await load(env, enabled) : "";
  for (const domain of withParents(name)) {
    const found = findSum(text, domain) & enabled;
    if (found) rule ??= domain;
    sum |= found;
  }
  return { reasons: lists.filter(({ bit }) => sum & bit).map(({ id }) => id), rule };
}

/** A Worker has 128 MB, and a value in KV at most 25. */
const MAX_DOWNLOAD = 10_000_000;
const MAX_BLOCKLIST = 20_000_000;

async function readText({ body }: Response): Promise<string> {
  let text = "";
  for await (const chunk of body?.pipeThrough(new TextDecoderStream()) ?? []) {
    text += chunk;
    if (text.length > MAX_DOWNLOAD) throw new Error("The list is larger than 10 MB");
  }
  return text;
}

async function download({ id, source }: OwnList): Promise<Download> {
  const response = await fetch(source);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const domains = parseList(await readText(response));
  if (!domains.length) throw new Error("The download contains no domains");
  const text = domains.join("\n");
  const bytes = new TextEncoder().encode(text);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).toHex();
  const updatedAt = new Date().toISOString();
  return { text, meta: { id, count: domains.length, bytes: bytes.length, version: hash.slice(0, 16), updatedAt } };
}

/** Stores new lists and builds the blocklist of all enabled ones. */
async function store(env: WorkerEnv, lists: OwnList[], downloads: Download[], meta: Meta): Promise<void> {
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
  if (text.length > MAX_BLOCKLIST) throw new DownloadError("All lists together are too large");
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
async function prepare(env: WorkerEnv, lists: OwnList[]): Promise<void> {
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
  prepare(env, enabledLists(await readSettings(env)));

/** Saves a selection after its blocklist exists. */
async function select(env: WorkerEnv, settings: StoredSettings): Promise<StoredSettings> {
  await prepare(env, enabledLists(settings));
  return saveSettings(env, settings);
}

/** Enables or disables a list of the catalog. Returns null if the catalog does not contain it. */
export async function switchList(env: WorkerEnv, id: string, enabled: boolean): Promise<StoredSettings | null> {
  if (!catalog.some((list) => list.id === id)) return null;
  const settings = await readSettings(env);
  const lists = catalog.filter((list) => (list.id === id ? enabled : settings.lists.includes(list.id)));
  return select(env, { ...settings, lists: lists.map((list) => list.id) });
}

/** The bits that the catalog leaves free. A higher one would make the sum negative. */
const OWN_BITS = Array.from({ length: 31 }, (_, i) => 2 ** i).filter((bit) =>
  catalog.every((list) => list.bit !== bit),
);

/** Adds a list from any address. Returns what is wrong with the input, if anything is. */
export async function addOwnList(env: WorkerEnv, name: string, address: string) {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!slug || name.length > 64) return "INVALID_NAME";
  const url = URL.parse(address.trim());
  if (url?.protocol !== "https:") return "INVALID_ADDRESS";
  const settings = await readSettings(env);
  const id = `own-${slug}`;
  if (settings.own.some((list) => list.id === id)) return "NAME_TAKEN";
  const bit = OWN_BITS.find((bit) => settings.own.every((list) => list.bit !== bit));
  if (!bit) return "TOO_MANY_LISTS";
  // The bit can have belonged to a list that is gone. Its blocklists are wrong now.
  for (const key of await blocklistKeys(env)) {
    if (Number(key.slice(BLOCKLIST_PREFIX.length)) & bit) await env.STORE.delete(key);
  }
  return select(env, { ...settings, own: [...settings.own, { id, bit, name: name.trim(), source: url.href }] });
}

export async function removeOwnList(env: WorkerEnv, id: string): Promise<StoredSettings> {
  const settings = await readSettings(env);
  const own = settings.own.filter((list) => list.id !== id);
  if (own.length === settings.own.length) return settings;
  const saved = await select(env, { ...settings, own });
  const { [id]: _, ...meta } = await readMeta(env);
  await env.STORE.put(META_KEY, JSON.stringify(meta));
  await env.STORE.delete(listKey(id));
  return saved;
}

/** Downloads the enabled lists. A list that fails keeps its last good state. */
export async function refreshLists(env: WorkerEnv) {
  const lists = enabledLists(await readSettings(env));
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
