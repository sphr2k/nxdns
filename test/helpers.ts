import * as DnsPacket from "@portable/dns-packet";
import { reset } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { vi } from "vitest";
import { createClient } from "../src/client";
import { DNS_TYPE } from "../src/dns-message";
import type { WorkerEnv } from "../src/env";

export const ORIGIN = "https://dns.example.com";
export const ISSUER = "https://team.cloudflareaccess.com";
export const AUDIENCE = "audience";

const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), kid: "1", alg: "RS256" };

export const createToken = (claims: { aud?: string; iss?: string; exp?: string } = {}, key = privateKey) =>
  new SignJWT()
    .setProtectedHeader({ alg: "RS256", kid: "1" })
    .setIssuer(claims.iss ?? ISSUER)
    .setAudience(claims.aud ?? AUDIENCE)
    .setExpirationTime(claims.exp ?? "1h")
    .sign(key);
const token = await createToken();

export type Logged = { indexes?: unknown[]; blobs?: unknown[]; doubles?: number[] };

/** The Worker in a new isolate with empty storage. `web` holds the answers of other servers by URL. */
export async function startWorker(overrides: Partial<WorkerEnv> = {}) {
  await reset();
  const web: Record<string, (request: Request) => Response | Promise<Response>> = {
    [`${ISSUER}/cdn-cgi/access/certs`]: () => Response.json({ keys: [jwk] }),
  };
  const requests: Request[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo, init?: RequestInit) => {
    const request = new Request(input, init);
    requests.push(request.clone());
    return web[request.url]?.(request) ?? new Response("Not found", { status: 404 });
  });
  const logged: Logged[] = [];
  const workerEnv = {
    ...env,
    ACCESS_ISSUER: ISSUER,
    ACCESS_AUD: AUDIENCE,
    QUERIES: { writeDataPoint: (point: Logged) => void logged.push(point) },
    ...overrides,
  } as WorkerEnv;

  const load = async () => (vi.resetModules(), (await import("../src/index")).default);
  let worker = await load();
  const call = (path: string, init?: RequestInit) =>
    worker.fetch(new Request(ORIGIN + path, init) as Parameters<typeof worker.fetch>[0], workerEnv);

  return {
    env: workerEnv,
    web,
    requests,
    logged,
    call,
    /** The same storage, seen by another isolate. */
    restart: async () => void (worker = await load()),
    scheduled: () => worker.scheduled({} as ScheduledController, workerEnv),
    /** The client of the dashboard after the login. */
    api: createClient({
      fetch: (path, init) => {
        const headers = new Headers(init.headers);
        headers.set("cf-access-jwt-assertion", token);
        headers.set("origin", ORIGIN);
        return call(path, { ...init, headers });
      },
    }),
    /** Answers of an upstream. */
    upstream: (answers: DnsPacket.ResourceRecord[], headers: Record<string, string> = {}) => {
      web["https://cloudflare-dns.com/dns-query"] = async (request) => {
        const { id, questions } = DnsPacket.decode(new Uint8Array(await request.arrayBuffer()));
        const body = DnsPacket.encode({ type: "response", id, questions, answers }, { compress: true });
        return new Response(body, { headers: { "content-type": DNS_TYPE, ...headers } });
      };
    },
  };
}
export type TestWorker = Awaited<ReturnType<typeof startWorker>>;

export const DEFAULT_LISTS = ["hagezi-pro", "oisd-big", "hagezi-tif-mini"];
const HAGEZI = "https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard";
export const SOURCES = {
  pro: `${HAGEZI}/pro-onlydomains.txt`,
  oisd: "https://big.oisd.nl/domainswild2",
  tif: `${HAGEZI}/tif.mini-onlydomains.txt`,
  apple: `${HAGEZI}/native.apple-onlydomains.txt`,
};

/** Serves small versions of the default lists. */
export function serveLists({ web }: TestWorker) {
  web[SOURCES.pro] = () => new Response("# HaGeZi\nads.com\ntracker.net\n");
  web[SOURCES.oisd] = () => new Response("# OISD\n*.ads.com\n*.metrics.shop.de\n");
  web[SOURCES.tif] = () => new Response("# TIF\nevil.ads.com\nphishing.org\n");
}

/** Creates a device and returns its key. */
export async function addDevice(worker: TestWorker, name = "phone"): Promise<string> {
  return (await worker.api.devices.add({ name })).key;
}

export const createQuery = (name: string, type: DnsPacket.RecordType = "A", packet: DnsPacket.Packet = {}) =>
  DnsPacket.encode({ id: 4711, flags: { rd: true }, questions: [{ name, type }], ...packet });

export async function ask(worker: TestWorker, key: string, message: Uint8Array<ArrayBuffer>) {
  const response = await worker.call(`/dns-query/${key}`, {
    method: "POST",
    headers: { "content-type": DNS_TYPE },
    body: message,
  });
  const bytes = new Uint8Array(await response.arrayBuffer());
  return { response, bytes, packet: response.ok ? DnsPacket.decode(bytes) : undefined };
}
