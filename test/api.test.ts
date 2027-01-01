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

/** A call without the client. */
const post = async (path: string, token?: string, headers: Record<string, string> = { origin: ORIGIN }, body = "{}") =>
  worker.call(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers, ...(token && { "cf-access-jwt-assertion": token }) },
    body,
  });

test("only tokens of our Access application get in", async () => {
  for (const path of ["/rpc/settings/get", "/rpc/settings/update"]) {
    const status = async (token?: string) => (await post(path, token)).status;
    expect(await status()).toBe(401);
    expect(await status("nonsense")).toBe(401);
    expect(await status(await createToken({ aud: "other" }))).toBe(401);
    expect(await status(await createToken({ iss: "https://other.cloudflareaccess.com" }))).toBe(401);
    expect(await status(await createToken({ exp: "-1h" }))).toBe(401);
    expect(await status(await createToken({}, (await generateKeyPair("RS256")).privateKey))).toBe(401);
  }
  expect((await worker.call("/api/icon?domain=example.com")).status).toBe(401);
  expect((await post("/rpc/settings/get", await createToken())).status).toBe(200);
});

test("without configuration, nobody gets in", async () => {
  worker = await startWorker({ ACCESS_ISSUER: "", ACCESS_AUD: "" } as object);
  expect((await post("/rpc/settings/get", await createToken())).status).toBe(401);
});

test("only a POST from the dashboard itself is accepted", async () => {
  const token = await createToken();
  const change = '{"json":{"upstream":"google"}}';
  expect((await post("/rpc/settings/update", token, { origin: "https://evil.com" }, change)).status).toBe(403);
  expect((await post("/rpc/settings/update", token, {}, change)).status).toBe(403);
  const get = await worker.call("/rpc/settings/get", { headers: { "cf-access-jwt-assertion": token, origin: ORIGIN } });
  expect(get.status).toBe(403);
  expect(await worker.api.settings.get()).toEqual(DEFAULTS);
});

test("unknown routes", async () => {
  expect((await worker.call("/nothing")).status).toBe(404);
  expect((await post("/rpc/nothing", await createToken())).status).toBe(404);
});

test("unexpected errors stay in the log", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  worker.env.STORE = { get: () => Promise.reject(new Error("internal detail")) } as unknown as KVNamespace;
  const response = await worker.call("/apple.mobileconfig?key=secret");
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("detail");
  const answer = await post("/rpc/settings/get", await createToken());
  expect(answer.status).toBe(500);
  expect(await answer.text()).not.toContain("detail");
  expect(error).toHaveBeenCalledTimes(2);
  expect(error.mock.calls.flat().map(String).join()).not.toContain("secret");
});

const DEFAULTS = { lists: DEFAULT_LISTS, allow: [], deny: [], blockMode: "null-ip", upstream: "cloudflare" };

test("settings", async () => {
  expect(await worker.api.settings.get()).toEqual(DEFAULTS);
  const changed = { ...DEFAULTS, upstream: "google" };
  expect(await worker.api.settings.update({ upstream: "google" })).toEqual(changed);
  for (const input of [{ upstream: "toString" }, { blockMode: 1 }, [], "text"]) {
    await expect(worker.api.settings.update(input as object)).rejects.toMatchObject({ code: "BAD_REQUEST" });
  }
  // Only the operations for rules and lists can change these.
  await worker.api.settings.update({ deny: ["a.com"], lists: [] } as object);
  expect(await worker.api.settings.get()).toEqual(changed);
  // No list has been touched.
  expect(worker.requests.filter(({ url }) => !url.includes("cloudflareaccess"))).toEqual([]);
});

test("stored settings are cleaned", async () => {
  await worker.env.STORE.put(
    "settings",
    JSON.stringify({ lists: ["gone", "native-apple", "native-apple"], allow: ["b.com", "a.com.", 7], deny: 1 }),
  );
  expect(await worker.api.settings.get()).toEqual({ ...DEFAULTS, lists: ["native-apple"], allow: ["a.com", "b.com"] });
});

test("a domain is on one list at most", async () => {
  expect(await worker.api.rules.deny({ domain: "https://*.B.com/x" })).toEqual({ ...DEFAULTS, deny: ["b.com"] });
  expect(await worker.api.rules.deny({ domain: "a.com" })).toMatchObject({ deny: ["a.com", "b.com"] });
  expect(await worker.api.rules.deny({ domain: "a.com" })).toMatchObject({ deny: ["a.com", "b.com"] });
  expect(await worker.api.rules.allow({ domain: "b.com" })).toMatchObject({ allow: ["b.com"], deny: ["a.com"] });
  expect(await worker.api.rules.remove({ domain: "a.com" })).toMatchObject({ allow: ["b.com"], deny: [] });
  for (const kind of ["allow", "deny", "remove"] as const) {
    await expect(worker.api.rules[kind]({ domain: "nonsense" })).rejects.toMatchObject({ code: "INVALID_DOMAIN" });
  }
});

test("a full list takes no further domain", async () => {
  const deny = Array.from({ length: 5000 }, (_, i) => `d${i}.com`).sort();
  await worker.env.STORE.put("settings", JSON.stringify({ deny }));
  await expect(worker.api.rules.deny({ domain: "a.com" })).rejects.toMatchObject({ code: "RULES_FULL" });
  expect((await worker.api.rules.deny({ domain: "d1.com" })).deny).toEqual(deny);
});

test("devices, and the lists that the first one needs", async () => {
  await expect(worker.api.devices.add({ name: "phone" })).rejects.toMatchObject({
    code: "DOWNLOAD_FAILED",
    message: "HaGeZi Multi PRO could not be downloaded: HTTP 404",
  });
  expect(await worker.api.devices.names()).toEqual([]);
  serveLists(worker);
  expect(await addDevice(worker)).toMatch(/^\w{6}$/);
  expect(await worker.env.STORE.get("blocklist:11")).toContain("ads.com\t3\n");
  await expect(worker.api.devices.add({ name: "phone" })).rejects.toMatchObject({ code: "NAME_TAKEN" });
  await expect(worker.api.devices.add({ name: "Not valid" })).rejects.toMatchObject({ code: "INVALID_NAME" });
  expect(await worker.api.devices.names()).toEqual(["phone"]);
  await worker.api.devices.remove({ name: "phone" });
  expect(await worker.api.devices.names()).toEqual([]);
});

test("the test of a domain", async () => {
  serveLists(worker);
  await addDevice(worker);
  await worker.api.rules.allow({ domain: "good.ads.com" });
  await worker.api.rules.deny({ domain: "bad.com" });
  const check = (domain: string) => worker.api.rules.test({ domain });
  expect(await check("https://x.Evil.ads.com/")).toEqual({
    domain: "x.evil.ads.com",
    blocked: true,
    reasons: DEFAULT_LISTS,
    rule: "evil.ads.com",
  });
  expect(await check("a.good.ads.com")).toMatchObject({ blocked: false, reasons: ["allowlist"], rule: "good.ads.com" });
  expect(await check("a.bad.com")).toMatchObject({ blocked: true, reasons: ["denylist"], rule: "bad.com" });
  expect(await check("ads.com.de")).toMatchObject({ blocked: false, reasons: [], rule: null });
  await expect(check("localhost")).rejects.toMatchObject({ code: "INVALID_DOMAIN" });
});

test("a new selection has its blocklist before it is saved", async () => {
  serveLists(worker);
  await addDevice(worker);
  const downloads = worker.requests.length;
  await expect(worker.api.lists.enable({ id: "native-apple" })).rejects.toMatchObject({
    code: "DOWNLOAD_FAILED",
    message: "HaGeZi Native Apple could not be downloaded: HTTP 404",
  });
  expect(await worker.api.settings.get()).toEqual(DEFAULTS);

  worker.web[SOURCES.apple] = () => new Response("metrics.apple.com");
  const lists = [...DEFAULT_LISTS, "native-apple"];
  expect(await worker.api.lists.enable({ id: "native-apple" })).toEqual({ ...DEFAULTS, lists });
  expect(await worker.env.STORE.get("blocklist:139")).toContain("metrics.apple.com\t128\n");
  expect(await worker.api.rules.test({ domain: "metrics.apple.com" })).toMatchObject({ reasons: ["native-apple"] });
  // Only the new list was downloaded, twice.
  expect(worker.requests.slice(downloads).map(({ url }) => url)).toEqual([SOURCES.apple, SOURCES.apple]);

  for (const id of lists) await worker.api.lists.disable({ id });
  expect(await worker.api.settings.get()).toMatchObject({ lists: [] });
  expect(await worker.api.rules.test({ domain: "ads.com" })).toMatchObject({ blocked: false });
  await expect(worker.api.lists.enable({ id: "gone" })).rejects.toMatchObject({ code: "UNKNOWN_LIST" });
});

test("refresh", async () => {
  serveLists(worker);
  worker.web[SOURCES.oisd] = () => new Response(null, { status: 500 });
  const first = await worker.api.lists.refresh();
  expect(first).toEqual({
    updated: ["hagezi-pro", "hagezi-tif-mini"],
    unchanged: [],
    failed: [{ id: "oisd-big", error: "HTTP 500" }],
  });
  const catalog = await worker.api.lists.all();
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
  const headers = { "cf-access-jwt-assertion": await createToken() };
  const icon = (path: string) => worker.call(`/api/${path}`, { headers });
  const url = "https://icons.duckduckgo.com/ip3/example.co.uk.ico";
  worker.web[url] = () => new Response("icon", { headers: { "content-type": "image/x-icon" } });
  const found = await icon("icon?domain=secret.www.example.co.uk");
  expect(await found.text()).toBe("icon");
  expect(worker.requests.at(-1)?.url).toBe(url);
  worker.web[url] = () => new Response("<html>", { headers: { "content-type": "text/html" } });
  const missing = await icon("icon?domain=example.co.uk");
  expect([missing.status, await missing.text()]).toEqual([404, ""]);
  expect((await icon("icon?domain=nonsense")).status).toBe(404);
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
