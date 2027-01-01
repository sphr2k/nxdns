import * as DnsPacket from "@portable/dns-packet";
import { beforeEach, expect, test, vi } from "vitest";
import { addDevice, ask, createQuery, serveLists, startWorker, type TestWorker } from "./helpers";

let worker: TestWorker;
let key: string;
beforeEach(async () => {
  worker = await startWorker();
  serveLists(worker);
  worker.upstream([{ name: "example.com", type: "A", ttl: 60, data: "192.0.2.1" }]);
  key = await addDevice(worker);
});
const UPSTREAM = "https://cloudflare-dns.com/dns-query";
const upstreamRequests = () => worker.requests.filter(({ url }) => url === UPSTREAM);
const base64url = (bytes: Uint8Array) => bytes.toBase64({ alphabet: "base64url", omitPadding: true });

test("an unknown key gets 403", async () => {
  const { response } = await ask(worker, "wrong", createQuery("example.com"));
  expect(response.status).toBe(403);
  expect((await worker.call("/dns-query/")).status).toBe(403);
});

test("a query goes to the upstream byte by byte, and so does the answer", async () => {
  const answer = new Uint8Array([1, 2, 3]);
  worker.web[UPSTREAM] = () => new Response(answer, { headers: { "cache-control": "max-age=17" } });
  const query = createQuery("WWW.example.com", "HTTPS", { additionals: [{ type: "OPT", dnssecOk: true }] });
  const response = await worker.call(`/dns-query/${key}?dns=${base64url(query)}`);
  expect(response.headers.get("content-type")).toBe("application/dns-message");
  expect(response.headers.get("cache-control")).toBe("max-age=17");
  // Not a DNS message. It is passed on all the same.
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(answer);
  const [request, ...others] = upstreamRequests();
  expect(others).toEqual([]);
  expect(new Uint8Array(await request!.arrayBuffer())).toEqual(query);
  expect(worker.logged).toEqual([{ indexes: ["phone"], blobs: ["www.example.com", ""], doubles: [0] }]);
});

test("an answer without cache-control is kept for a minute", async () => {
  const { response } = await ask(worker, key, createQuery("example.com"));
  expect(response.headers.get("cache-control")).toBe("max-age=60");
});

test("the upstream of the settings", async () => {
  await worker.api("PUT", "settings", { upstream: "quad9" });
  worker.web["https://dns.quad9.net/dns-query"] = () => new Response("quad9");
  expect((await worker.call(`/dns-query/${key}?dns=${base64url(createQuery("a.com"))}`)).status).toBe(200);
  expect(upstreamRequests()).toEqual([]);
});

test.each([
  ["no message", ""],
  ["no base64url", "?dns=%%%"],
  ["no query", "?dns=AAAA"],
  ["too long", `?dns=${base64url(new Uint8Array([...createQuery("example.com"), ...new Uint8Array(4096)]))}`],
])("%s: 400", async (_, search) => {
  expect((await worker.call(`/dns-query/${key}${search}`)).status).toBe(400);
});

test("a body of another type: 400", async () => {
  const init = { method: "POST", headers: { "content-type": "text/plain" }, body: createQuery("example.com") };
  expect((await worker.call(`/dns-query/${key}`, init)).status).toBe(400);
});

test.each([
  ["an error", () => new Response(null, { status: 503 })],
  ["an outage", () => Promise.reject(new Error("offline"))],
])("the upstream has %s: 502", async (_, respond) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  worker.web[UPSTREAM] = respond;
  expect((await ask(worker, key, createQuery("example.com"))).response.status).toBe(502);
  expect(worker.logged).toEqual([]);
});

test("a blocked name never reaches the upstream and is logged with all lists", async () => {
  const { response, packet } = await ask(worker, key, createQuery("Evil.ads.com"));
  expect(response.headers.get("cache-control")).toBe("max-age=300");
  expect(packet?.answers).toMatchObject([{ type: "A", ttl: 300, data: "0.0.0.0" }]);
  expect(upstreamRequests()).toEqual([]);
  expect(worker.logged).toEqual([
    { indexes: ["phone"], blobs: ["evil.ads.com", "hagezi-pro,oisd-big,hagezi-tif-mini"], doubles: [1] },
  ]);
});

test("blocking with NXDOMAIN", async () => {
  await worker.api("PUT", "settings", { blockMode: "nxdomain" });
  expect((await ask(worker, key, createQuery("ads.com"))).packet).toMatchObject({ rcode: "NXDOMAIN", answers: [] });
});

test("a dot inside a label matches no rule", async () => {
  const message = createQuery("x\\.ads.com");
  expect((await ask(worker, key, message)).packet?.answers).toMatchObject([{ data: "192.0.2.1" }]);
});

test("the connection test", async () => {
  const id = crypto.randomUUID();
  const { response, packet } = await ask(worker, key, createQuery(`${id}.nxdns.test`));
  expect(packet?.rcode).toBe("NXDOMAIN");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(worker.logged).toEqual([]);
  expect(await (await worker.api("GET", `probe?id=${id}`)).json()).toEqual({ device: "phone" });
  expect(await (await worker.api("GET", "probe?id=other")).json()).toEqual({ device: null });
});

const cloaked: DnsPacket.ResourceRecord[] = [
  { name: "www.shop.de", type: "CNAME", data: "cdn.shop.de" },
  { name: "cdn.shop.de", type: "CNAME", data: "x.Tracker.net" },
  { name: "x.tracker.net", type: "A", data: "192.0.2.1" },
];

test("a CNAME to a blocked name blocks the query", async () => {
  worker.upstream(cloaked);
  const { packet } = await ask(worker, key, createQuery("www.shop.de"));
  expect(packet?.answers).toMatchObject([{ name: "www.shop.de", data: "0.0.0.0" }]);
  expect(worker.logged).toEqual([{ indexes: ["phone"], blobs: ["www.shop.de", "hagezi-pro"], doubles: [1] }]);
});

test.each(["www.shop.de", "cdn.shop.de"])("%s on the allowlist ends the search for cloaking", async (domain) => {
  await worker.api("PUT", "settings", { allow: [domain] });
  worker.upstream(cloaked);
  expect((await ask(worker, key, createQuery("www.shop.de"))).packet?.answers).toHaveLength(3);
  expect(worker.logged).toEqual([{ indexes: ["phone"], blobs: ["www.shop.de", "allowlist"], doubles: [0] }]);
});

test("the blocklist in use survives an outage of KV, a missing one blocks nothing until it is back", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const answerTo = async (name: string) => (await ask(worker, key, createQuery(name))).packet?.answers;
    await worker.restart();
    expect(await answerTo("ads.com")).toMatchObject([{ data: "0.0.0.0" }]);

    const kv = worker.env.STORE;
    worker.env.STORE = { get: () => Promise.reject(new Error("KV is down")) } as unknown as KVNamespace;
    vi.advanceTimersByTime(31 * 60_000);
    for (let i = 0; i < 2; i++) expect(await answerTo("ads.com")).toMatchObject([{ data: "0.0.0.0" }]);
    worker.env.STORE = kv;

    const text = (await kv.get("blocklist:11"))!;
    await kv.delete("blocklist:11");
    await worker.restart();
    expect(await answerTo("ads.com")).toMatchObject([{ data: "192.0.2.1" }]);
    await kv.put("blocklist:11", text);
    expect(await answerTo("ads.com")).toMatchObject([{ data: "0.0.0.0" }]);
  } finally {
    vi.useRealTimers();
  }
});
