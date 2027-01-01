import { waitUntil } from "cloudflare:workers";
import { Cached } from "./cached";
import type { Device } from "./contract";
import type { WorkerEnv } from "./env";

/** Key by device name. A key only lets a device ask, so the dashboard may show it again. */
type Devices = Record<string, string>;

const STORE_KEY = "devices";
export const isDeviceName = (name: string): boolean => /^[a-z0-9][a-z0-9-]{0,31}$/.test(name);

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

/** Name of the device with this key. */
export async function findDevice(env: WorkerEnv, key: string): Promise<string | undefined> {
  const entries = Object.entries(await devices.get(env));
  const name = entries.find(([, known]) => known === key)?.[0];
  return name ?? learnKey(env, key, entries);
}

/** Only for this release: replaces the hash that earlier ones have stored with the key that the device sends. */
async function learnKey(env: WorkerEnv, key: string, entries: [string, string][]): Promise<string | undefined> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))).toHex();
  const name = entries.find(([, known]) => known === hash)?.[0];
  if (name) {
    const learn = async () => save(env, { ...(await read(env)), [name]: key });
    waitUntil(learn().catch((error: unknown) => console.error("Key", error)));
  }
  return name;
}

export async function listDevices(env: WorkerEnv): Promise<Device[]> {
  const entries = Object.entries(await read(env)).map(([name, key]) => ({ name, key }));
  return entries.sort((a, b) => (a.name < b.name ? -1 : 1));
}

/** Returns the key of the new device, or null if the name is taken. */
export async function addDevice(env: WorkerEnv, name: string): Promise<string | null> {
  const current = await read(env);
  if (Object.hasOwn(current, name)) return null;
  const key = createKey();
  await save(env, { ...current, [name]: key });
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
