import { createRemoteJWKSet, jwtVerify } from "jose";

/** The variables of a Worker that checks the token itself. */
export type AccessEnv = { ACCESS_ISSUER?: string; ACCESS_AUD?: string };

const ISSUER_RE = /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/;
let keys: ReturnType<typeof createRemoteJWKSet> | undefined;

/**
 * Whether Cloudflare Access has let this request through. Access does the OIDC login in front of the Worker, and its
 * policy decides who gets in. A Worker with static assets gets no `ctx.access`, so there the signed token counts.
 * Without configuration, nobody gets in.
 */
export async function isSignedIn(
  request: Request,
  env: AccessEnv,
  ctx: Pick<ExecutionContext, "access">,
): Promise<boolean> {
  // Only `cf dev`. A build replaces the mode with "production", and the code goes away.
  if (import.meta.env.MODE === "development") return true;
  if (ctx.access) return true;
  const token = request.headers.get("cf-access-jwt-assertion");
  const { ACCESS_ISSUER: issuer = "", ACCESS_AUD: audience } = env;
  if (!token || !audience || !ISSUER_RE.test(issuer)) return false;
  keys ??= createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
  try {
    await jwtVerify(token, keys, { issuer, audience, algorithms: ["RS256"] });
    return true;
  } catch {
    return false;
  }
}
