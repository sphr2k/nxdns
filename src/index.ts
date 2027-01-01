import { isAuthenticated, isFromDashboard } from "./access";
import { rpcHandler } from "./api";
import { findDevice } from "./devices";
import type { WorkerEnv } from "./env";
import { json, text } from "./http";
import { icon } from "./icon";
import { refreshLists } from "./lists";
import { createProfile } from "./profile";
import { resolve } from "./resolve";
import { readSettings } from "./settings";

const DNS_PATH = "/dns-query/";
const RPC_PATH = "/rpc";

async function route(request: Request, env: WorkerEnv): Promise<Response> {
  const url = new URL(request.url);
  const { method } = request;
  if (url.pathname.startsWith(`${RPC_PATH}/`)) return rpc(request, env, url);
  if (url.pathname === "/api/icon" && method === "GET") {
    return (await isAuthenticated(request, env)) ? icon(url.searchParams.get("domain")) : text("Not signed in", 401);
  }
  if (url.pathname.startsWith(DNS_PATH) && (method === "GET" || method === "POST")) {
    return resolve(request, env, url, url.pathname.slice(DNS_PATH.length));
  }
  if (url.pathname === "/apple.mobileconfig" && method === "GET") return profile(env, url);
  return text("Not found", 404);
}

/** The dashboard, behind the login. */
async function rpc(request: Request, env: WorkerEnv, url: URL): Promise<Response> {
  if (!(await isAuthenticated(request, env))) return json({ error: "Not signed in" }, 401);
  if (!isFromDashboard(request, url)) return json({ error: "Not from the dashboard" }, 403);
  const { response } = await rpcHandler.handle(request, { prefix: RPC_PATH, context: { env } });
  if (!response) return json({ error: "Not found" }, 404);
  response.headers.set("cache-control", "no-store");
  return response;
}

async function profile(env: WorkerEnv, url: URL): Promise<Response> {
  const key = url.searchParams.get("key") ?? "";
  const device = await findDevice(env, key);
  if (!device) return text("Unknown device", 403);
  return new Response(createProfile(url, device, key), {
    headers: {
      "content-type": "application/x-apple-aspen-config",
      "content-disposition": `attachment; filename="nxdns-${device}.mobileconfig"`,
      "cache-control": "no-store",
    },
  });
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (error) {
      // Without the URL: it can contain the key of a device.
      console.error(error);
      return json({ error: "Internal error" }, 500);
    }
  },

  async scheduled(_controller, env) {
    const { lists } = await readSettings(env);
    console.log("Lists refreshed", await refreshLists(env, lists));
  },
} satisfies ExportedHandler<WorkerEnv>;
