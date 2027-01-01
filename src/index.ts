import { isSignedIn } from "../worker-kit/access";
import { isRpc } from "../worker-kit/rpc";
import { handleRpc } from "./api";
import { findDevice } from "./devices";
import type { WorkerEnv } from "./env";
import { json, text } from "./http";
import { icon } from "./icon";
import { refreshLists } from "./lists";
import { createProfile } from "./profile";
import { resolve } from "./resolve";
import { readSettings } from "./settings";

const DNS_PATH = "/dns-query/";

async function route(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const { method } = request;
  if (isRpc(url)) return handleRpc(request, env, ctx);
  if (url.pathname === "/api/icon" && method === "GET") {
    return (await isSignedIn(request, env, ctx)) ? icon(url.searchParams.get("domain")) : text("Not signed in", 401);
  }
  if (url.pathname.startsWith(DNS_PATH) && (method === "GET" || method === "POST")) {
    return resolve(request, env, url, url.pathname.slice(DNS_PATH.length));
  }
  if (url.pathname === "/apple.mobileconfig" && method === "GET") return profile(env, url);
  return text("Not found", 404);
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
  async fetch(request, env, ctx) {
    try {
      return await route(request, env, ctx);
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
