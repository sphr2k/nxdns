import { generateKeyPair } from "jose";
import { beforeEach, expect, test, vi } from "vitest";
import {
  addDevice,
  createToken,
  DEFAULT_LISTS,
  ORIGIN,
  serveLists,
  SOURCES,
  startWorker,
  type TestWorker,
} from "./helpers";

let worker: TestWorker;
beforeEach(async () => void (worker = await startWorker()));
const json = async (response: Promise<Response>) => (await response).json<any>();

test("only tokens of our Access application get in", async () => {
  const status = async (token?: string) =>
    (await worker.call("/api/settings", { headers: token ? { "cf-access-jwt-assertion": token } : {} })).status;
  expect(await status(await createToken())).toBe(200);
  expect(await status()).toBe(401);
  expect(await status("nonsense")).toBe(401);
  expect(await status(await createToken({ aud: "other" }))).toBe(401);
  expect(await status(await createToken({ iss: "https://other.cloudflareaccess.com" }))).toBe(401);
  expect(await status(await createToken({ exp: "-1h" }))).toBe(401);
  expect(await status(await createToken({}, (await generateKeyPair("RS256")).privateKey))).toBe(401);
});

test("without configuration, nobody gets in", async () => {
  worker = await startWorker({ ACCESS_ISSUER: "", ACCESS_AUD: "" } as object);
  expect((await worker.api("GET", "settings")).status).toBe(401);
});

test("a change from another site is refused", async () => {
  const headers = { "cf-access-jwt-assertion": await createToken(), origin: "https://evil.com" };
  const response = await worker.call("/api/settings", { method: "PUT", headers, body: "{}" });
  expect(response.status).toBe(403);
});

test("unknown routes and unexpected errors", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await worker.call("/nothing")).status).toBe(404);
  expect((await worker.api("GET", "nothing")).status).toBe(404);
  worker.env.STORE = { get: () => Promise.reject(new Error("internal detail")) } as unknown as KVNamespace;
  const response = await worker.call("/apple.mobileconfig?key=secret");
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("detail");
  expect(error).toHaveBeenCalled();
  expect(error.mock.calls.flat().map(String).join()).not.toContain("secret");
});

const DEFAULTS = { lists: DEFAULT_LISTS, allow: [], deny: [], blockMode: "null-ip", upstream: "cloudflare" };

test("settings are cleaned on the way in and out", async () => {
  expect(await json(worker.api("GET", "settings"))).toEqual(DEFAULTS);
  const changes = {
    allow: ["https://*.B.com/x", "b.com", "a.com.", "nonsense", 7],
    upstream: "toString",
    blockMode: 1,
  };
  const changed = { ...DEFAULTS, allow: ["a.com", "b.com"] };
  expect(await json(worker.api("PUT", "settings", changes))).toEqual(changed);
  // No list has been touched.
  expect(worker.requests.filter(({ url }) => !url.includes("cloudflareaccess"))).toEqual([]);

  await worker.env.STORE.put("settings", JSON.stringify({ lists: ["gone", "native-apple", "native-apple"], deny: 1 }));
  expect(await json(worker.api("GET", "settings"))).toEqual({ ...DEFAULTS, lists: ["native-apple"] });
});

test("at the limit, the new domain is left out", async () => {
  const deny = Array.from({ length: 5000 }, (_, i) => `d${i}.com`);
  const settings = await json(worker.api("PUT", "settings", { deny: [...deny, "a.com"] }));
  expect(settings.deny).toEqual(deny.sort());
});

test.each(["[]", "null", "{", '"text"'])("the settings %s: 400", async (body) => {
  const headers = { "cf-access-jwt-assertion": await createToken(), origin: ORIGIN };
  const response = await worker.call("/api/settings", { method: "PUT", headers, body });
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: expect.any(String) });
});

test("devices, and the lists that the first one needs", async () => {
  expect((await worker.api("POST", "devices", { name: "phone" })).status).toBe(502);
  expect(await json(worker.api("GET", "devices"))).toEqual([]);
  serveLists(worker);
  expect(await addDevice(worker)).toMatch(/^\w{6}$/);
  expect(await worker.env.STORE.get("blocklist:11")).toContain("ads.com\t3\n");
  expect((await worker.api("POST", "devices", { name: "phone" })).status).toBe(400);
  expect((await worker.api("POST", "devices", { name: "Not valid" })).status).toBe(400);
  expect(await json(worker.api("GET", "devices"))).toEqual(["phone"]);
  expect(await json(worker.api("DELETE", "devices?name=phone"))).toEqual({ ok: true });
  expect(await json(worker.api("GET", "devices"))).toEqual([]);
});

test("the test of a domain", async () => {
  serveLists(worker);
  await addDevice(worker);
  await worker.api("PUT", "settings", { allow: ["good.ads.com"], deny: ["good.ads.com", "bad.com"] });
  const check = (domain: string) => json(worker.api("GET", `test?domain=${encodeURIComponent(domain)}`));
  expect(await check("https://x.Evil.ads.com/")).toEqual({
    domain: "x.evil.ads.com",
    blocked: true,
    reasons: DEFAULT_LISTS,
    rule: "evil.ads.com",
  });
  expect(await check("a.good.ads.com")).toMatchObject({ blocked: false, reasons: ["allowlist"], rule: "good.ads.com" });
  expect(await check("a.bad.com")).toMatchObject({ blocked: true, reasons: ["denylist"], rule: "bad.com" });
  expect(await check("ads.com.de")).toMatchObject({ blocked: false, reasons: [], rule: null });
  expect((await worker.api("GET", "test?domain=localhost")).status).toBe(400);
});

test("a new selection has its blocklist before it is saved", async () => {
  serveLists(worker);
  await addDevice(worker);
  const downloads = worker.requests.length;
  const lists = [...DEFAULT_LISTS, "native-apple"];
  const failed = await worker.api("PUT", "settings", { lists });
  expect(failed.status).toBe(502);
  expect(await failed.json()).toEqual({ error: "HaGeZi Native Apple could not be downloaded: HTTP 404" });
  expect(await json(worker.api("GET", "settings"))).toEqual(DEFAULTS);

  worker.web[SOURCES.apple] = () => new Response("metrics.apple.com");
  expect(await json(worker.api("PUT", "settings", { lists }))).toEqual({ ...DEFAULTS, lists });
  expect(await worker.env.STORE.get("blocklist:139")).toContain("metrics.apple.com\t128\n");
  expect(await json(worker.api("GET", "test?domain=metrics.apple.com"))).toMatchObject({ reasons: ["native-apple"] });
  // Only the new list was downloaded, twice.
  expect(worker.requests.slice(downloads).map(({ url }) => url)).toEqual([SOURCES.apple, SOURCES.apple]);

  expect(await json(worker.api("PUT", "settings", { lists: [] }))).toMatchObject({ lists: [] });
  expect(await json(worker.api("GET", "test?domain=ads.com"))).toMatchObject({ blocked: false });
});

test("refresh", async () => {
  serveLists(worker);
  worker.web[SOURCES.oisd] = () => new Response(null, { status: 500 });
  const first = await json(worker.api("POST", "lists/refresh"));
  expect(first).toEqual({
    updated: ["hagezi-pro", "hagezi-tif-mini"],
    unchanged: [],
    failed: [{ id: "oisd-big", error: "HTTP 500" }],
  });
  const catalog = await json(worker.api("GET", "lists"));
  expect(catalog[0]).toMatchObject({
    id: "hagezi-pro",
    meta: { id: "hagezi-pro", count: 2, bytes: 19, version: expect.stringMatching(/^[0-9a-f]{16}$/) },
  });
  expect(catalog[1]).toMatchObject({ id: "oisd-big", meta: null });
  expect(await worker.env.STORE.get("list:hagezi-pro")).toBe("ads.com\ntracker.net");

  serveLists(worker);
  worker.web[SOURCES.pro] = () => new Response("half.com");
  await worker.env.STORE.put("blocklist:1", "old.com\t1");
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  await worker.scheduled();
  expect(log.mock.calls[0]).toContainEqual({
    updated: ["oisd-big"],
    unchanged: ["hagezi-tif-mini"],
    failed: [{ id: "hagezi-pro", error: "Only 1 domains, there were 2" }],
  });
  expect(await worker.env.STORE.get("blocklist:1")).toBeNull();
  expect(await worker.env.STORE.get("blocklist:11")).toBe(
    "ads.com\t3\nevil.ads.com\t8\nmetrics.shop.de\t2\nphishing.org\t8\ntracker.net\t1",
  );
});

test("the icon of a site", async () => {
  const url = "https://icons.duckduckgo.com/ip3/example.co.uk.ico";
  worker.web[url] = () => new Response("icon", { headers: { "content-type": "image/x-icon" } });
  const found = await worker.api("GET", "icon?domain=secret.www.example.co.uk");
  expect(await found.text()).toBe("icon");
  expect(worker.requests.at(-1)?.url).toBe(url);
  worker.web[url] = () => new Response("<html>", { headers: { "content-type": "text/html" } });
  const missing = await worker.api("GET", "icon?domain=example.co.uk");
  expect([missing.status, await missing.text()]).toEqual([404, ""]);
  expect((await worker.api("GET", "icon?domain=nonsense")).status).toBe(404);
  for (const { headers } of [found, missing]) {
    expect(headers.get("cache-control")).toBe("private, max-age=604800");
    expect(headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
  }
});

test("the Apple profile", async () => {
  serveLists(worker);
  const key = await addDevice(worker);
  expect((await worker.call("/apple.mobileconfig?key=wrong")).status).toBe(403);
  const response = await worker.call(`/apple.mobileconfig?key=${key}`);
  expect(response.headers.get("content-type")).toBe("application/x-apple-aspen-config");
  expect(response.headers.get("content-disposition")).toBe('attachment; filename="nxdns-phone.mobileconfig"');
  expect(response.headers.get("cache-control")).toBe("no-store");
  const xml = await response.text();
  for (const [name, value] of Object.entries({
    PayloadScope: "System",
    PayloadDisplayName: "nxdns (phone)",
    PayloadIdentifier: "com.example.dns.profile.phone",
    DNSProtocol: "HTTPS",
    ServerURL: `${ORIGIN}/dns-query/${key}`,
  })) {
    expect(xml).toContain(`<key>${name}</key><string>${value}</string>`);
  }
  expect(xml).toContain("<string>com.example.dns.dns.phone</string>");
  const uuids = xml.match(/[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}/g);
  expect(new Set(uuids).size).toBe(2);
});
