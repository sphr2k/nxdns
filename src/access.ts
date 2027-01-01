import { createRemoteJWKSet, jwtVerify } from "jose";
import type { WorkerEnv } from "./env";

const ISSUER_RE = /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/;
let keys: ReturnType<typeof createRemoteJWKSet> | undefined;

/**
 * Whether Cloudflare Access has let this request through. Access does the OIDC login in front of the Worker and signs
 * the result. Its policy decides who gets in. Without configuration, nobody does.
 */
export async function isAuthenticated(request: Request, env: WorkerEnv): Promise<boolean> {
  // Only `cf dev`. A build replaces the mode with "production", and the code goes away.
  if (import.meta.env.MODE === "development") return true;
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token || !env.ACCESS_AUD || !ISSUER_RE.test(env.ACCESS_ISSUER)) return false;
  keys ??= createRemoteJWKSet(new URL("/cdn-cgi/access/certs", env.ACCESS_ISSUER));
  try {
    await jwtVerify(token, keys, { issuer: env.ACCESS_ISSUER, audience: env.ACCESS_AUD, algorithms: ["RS256"] });
    return true;
  } catch {
    return false;
  }
}

/** Access sends its cookie with requests from other sites too, so a change must come from the dashboard. */
export function isFromDashboard(request: Request, url: URL): boolean {
  return request.method === "GET" || request.headers.get("origin") === url.origin;
}
