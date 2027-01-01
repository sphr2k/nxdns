import type { Verdict } from "./contract";
import { decide } from "./decide";
import { findDevice } from "./devices";
import { blockedAnswer, cnameTargets, DNS_TYPE, parseQuery, type Query, TTL } from "./dns-message";
import type { WorkerEnv } from "./env";
import { text } from "./http";
import { noteProbe } from "./probe";
import { currentSettings, type StoredSettings, UPSTREAMS } from "./settings";
import { record } from "./stats";

const MAX_BYTES = 4096;

/** DNS over HTTPS, RFC 8484. */
export async function resolve(request: Request, env: WorkerEnv, url: URL, key: string): Promise<Response> {
  const device = await findDevice(env, key);
  if (!device) return text("Unknown device", 403);
  const message = await readMessage(request, url);
  const query = message && message.length <= MAX_BYTES ? parseQuery(message) : null;
  if (!message || !query) return text("Not a DNS query", 400);
  if (await noteProbe(env, query.name, device)) return answer(blockedAnswer(query, "nxdomain"), "no-store");

  const settings = await currentSettings(env);
  const { response, verdict } = await resolveQuery(env, settings, message, query);
  if (response.ok) record(env, { device, domain: query.name, blocked: verdict.blocked, reasons: verdict.reasons });
  return response;
}

async function readMessage(request: Request, url: URL): Promise<Uint8Array<ArrayBuffer> | null> {
  if (request.method === "POST") {
    return request.headers.get("content-type") === DNS_TYPE ? new Uint8Array(await request.arrayBuffer()) : null;
  }
  try {
    return Uint8Array.fromBase64(url.searchParams.get("dns") ?? "", { alphabet: "base64url" });
  } catch {
    return null;
  }
}

async function resolveQuery(
  env: WorkerEnv,
  settings: StoredSettings,
  message: Uint8Array<ArrayBuffer>,
  query: Query,
): Promise<{ response: Response; verdict: Verdict }> {
  const blocked = () => answer(blockedAnswer(query, settings.blockMode), `max-age=${TTL}`);
  let verdict = await decide(env, settings, query.name);
  if (verdict.blocked) return { response: blocked(), verdict };

  const upstream = await fetch(UPSTREAMS[settings.upstream], {
    method: "POST",
    headers: { accept: DNS_TYPE, "content-type": DNS_TYPE },
    body: message,
  }).catch((error: unknown) => console.error("Upstream", error));
  if (!upstream?.ok) return { response: text("The upstream does not answer", 502), verdict };
  const bytes = new Uint8Array(await upstream.arrayBuffer());

  // CNAME cloaking: a tracker behind a harmless name of the site itself.
  if (!verdict.rule) {
    for (const target of cnameTargets(bytes)) {
      verdict = await decide(env, settings, target);
      if (verdict.blocked) return { response: blocked(), verdict };
      if (verdict.rule) break;
    }
  }
  return { response: answer(bytes, upstream.headers.get("cache-control") ?? "max-age=60"), verdict };
}

const answer = (body: Uint8Array<ArrayBuffer>, cacheControl: string) =>
  new Response(body, { headers: { "content-type": DNS_TYPE, "cache-control": cacheControl } });
