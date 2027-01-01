import { Cached } from "./cached";
import type { WorkerEnv } from "./env";

/** SHA-256 of the key by device name. The key itself is shown once and not stored. */
type Devices = Record<string, string>;

const STORE_KEY = "devices";
const NAME_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** Six letters and digits, short enough to type. */
function createKey(): string {
  let key = "";
  // 62 and 63 have no character and are drawn again, so that all characters are equally likely.
  while (key.length < 6) key += ALPHABET[crypto.getRandomValues(new Uint8Array(1))[0]! & 63] ?? "";
  return key;
}

const read = async (env: WorkerEnv): Promise<Devices> => (await env.STORE.get<Devices>(STORE_KEY, "json")) ?? {};
const devices = new Cached(read, 15_000);

export const clearDeviceCache = () => devices.clear();

async function hash(key: string): Promise<string> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))).toHex();
}

/** Name of the device with this key. */
export async function findDevice(env: WorkerEnv, key: string): Promise<string | undefined> {
  const wanted = await hash(key);
  return Object.entries(await devices.get(env)).find(([, known]) => known === wanted)?.[0];
}

export async function listDevices(env: WorkerEnv): Promise<string[]> {
  return Object.keys(await read(env)).sort();
}

/** Returns the key of the new device, or null if the name is invalid or taken. */
export async function addDevice(env: WorkerEnv, name: unknown): Promise<string | null> {
  const current = await read(env);
  if (typeof name !== "string" || !NAME_RE.test(name) || Object.hasOwn(current, name)) return null;
  const key = createKey();
  await save(env, { ...current, [name]: await hash(key) });
  return key;
}

export async function removeDevice(env: WorkerEnv, name: string): Promise<void> {
  const { [name]: _, ...rest } = await read(env);
  await save(env, rest);
}

async function save(env: WorkerEnv, value: Devices): Promise<void> {
  await env.STORE.put(STORE_KEY, JSON.stringify(value));
  devices.set(value);
}
