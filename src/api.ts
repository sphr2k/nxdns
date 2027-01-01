import { isAuthenticated, isFromDashboard } from "./access";
import { sumOfBits } from "./blocklist";
import catalog from "./catalog.json";
import { decide } from "./decide";
import { addDevice, listDevices, removeDevice } from "./devices";
import { toDomain } from "./domain";
import type { WorkerEnv } from "./env";
import { HttpError, json } from "./http";
import { icon } from "./icon";
import { prepareLists, readMeta, refreshLists } from "./lists";
import { findProbe } from "./probe";
import { cleanSettings, readSettings, saveSettings } from "./settings";
import { recentLogs, summary } from "./stats";

export async function api(request: Request, env: WorkerEnv, url: URL): Promise<Response> {
  if (!(await isAuthenticated(request, env))) return json({ error: "Not signed in" }, 401);
  if (!isFromDashboard(request, url)) return json({ error: "Not from the dashboard" }, 403);
  const param = (name: string) => url.searchParams.get(name) ?? "";

  switch (`${request.method} ${url.pathname.slice("/api/".length)}`) {
    case "GET settings":
      return json(await readSettings(env));
    case "PUT settings":
      return json(await changeSettings(env, await readObject(request)));
    case "GET devices":
      return json(await listDevices(env));
    case "POST devices": {
      const { name } = await readObject(request);
      await prepareLists(env, (await readSettings(env)).lists);
      const key = await addDevice(env, name);
      return key ? json({ key }) : json({ error: "The name is invalid or taken" }, 400);
    }
    case "DELETE devices":
      await removeDevice(env, param("name"));
      return json({ ok: true });
    case "GET probe":
      return json({ device: await findProbe(env, param("id")) });
    case "GET lists": {
      const meta = await readMeta(env);
      return json(catalog.map((list) => ({ ...list, meta: meta[list.id] ?? null })));
    }
    case "POST lists/refresh":
      return json(await refreshLists(env, (await readSettings(env)).lists));
    case "GET test": {
      const domain = toDomain(param("domain"));
      if (!domain) return json({ error: "The domain is invalid" }, 400);
      return json({ domain, ...(await decide(env, await readSettings(env), domain)) });
    }
    case "GET icon":
      return icon(param("domain"));
    case "GET stats":
      return json(await summary(env, toInteger(param("hours"), 1, 2160, 24), param("device") || undefined));
    case "GET logs": {
      const status = param("status");
      return json(
        await recentLogs(env, {
          blocked: status === "blocked" ? true : status === "allowed" ? false : undefined,
          search: param("q"),
          device: param("device"),
          offset: toInteger(param("offset"), 0, 10_000, 0),
        }),
      );
    }
    default:
      return json({ error: "Not found" }, 404);
  }
}

async function readObject(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== "object" || !body || Array.isArray(body)) throw new HttpError(400, "Not a JSON object");
  return body as Record<string, unknown>;
}

async function changeSettings(env: WorkerEnv, changes: Record<string, unknown>) {
  const current = await readSettings(env);
  const next = cleanSettings({ ...current, ...changes });
  // Before the save, so that no query sees a selection without its blocklist.
  if (sumOfBits(next.lists) !== sumOfBits(current.lists)) await prepareLists(env, next.lists);
  await saveSettings(env, next);
  return next;
}

/** An integer within the limits. */
function toInteger(value: string, min: number, max: number, fallback: number): number {
  const number = Number.parseInt(value, 10);
  return Number.isNaN(number) ? fallback : Math.min(max, Math.max(min, number));
}
