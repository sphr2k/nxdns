import type { WorkerEnv } from "./env";

/**
 * The dashboard looks up `<id>.nxdns.test`, a name that only this resolver
 * ever sees, and then asks which device that lookup came from.
 */
const PROBE_NAME = /^([0-9a-f-]{36})\.nxdns\.test$/;
const storeKey = (id: string) => `probe:${id}`;

/** True if `name` is a lookup of the dashboard. It is noted for a minute. */
export async function noteProbe(env: WorkerEnv, name: string, device: string): Promise<boolean> {
  const id = PROBE_NAME.exec(name)?.[1];
  if (!id) return false;
  // Browsers ask for several record types at once, and KV refuses simultaneous writes to one key. One is enough.
  await env.STORE.put(storeKey(id), device, { expirationTtl: 60 }).catch(() => {});
  return true;
}

export const findProbe = (env: WorkerEnv, id: string): Promise<string | null> => env.STORE.get(storeKey(id));
