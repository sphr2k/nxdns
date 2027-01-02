import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: process.env.CHROME });
const now = Math.floor(Date.now() / 3600000);
const hits = [
  { name: "example.org", hits: 320 },
  { name: "images.example.org", hits: 219 },
];
const fixtures = {
  "rules/test": { domain: "example.net", blocked: false, reasons: [], rule: null },
  "devices/all": [
    { name: "macbook", key: "test-key" },
    { name: "iphone", key: "test-key-2" },
  ],
  "devices/probe": { device: "macbook" },
  "lists/all": [
    { name: "Example filter", id: "demo", description: "Tracking protection", website: "", own: false, meta: null },
  ],
  "settings/get": {
    lists: ["demo"],
    allow: ["docs.example.org"],
    deny: ["ads.example.org"],
    upstream: "quad9",
    blockMode: "null-ip",
  },
  "history/summary": {
    series: Array.from({ length: 24 }, (_, i) => ({
      hour: now - 23 + i,
      total: Math.round(310 + 110 * Math.sin(i) + i * 4),
      blocked: 32 + i,
    })),
    allowed: hits,
    blocked: hits,
    roots: hits,
    devices: [{ name: "macbook", hits: 501 }],
    reasons: [{ name: "demo", hits: 52 }],
  },
  "history/page": {
    rows: [
      { domain: "ads.example.org", device: "macbook", at: Date.now(), blocked: true, hits: 23, reasons: ["demo"] },
      { domain: "www.example.org", device: "iphone", at: Date.now(), blocked: false, hits: 1, reasons: [] },
      {
        domain: "sync-alb-152764135.us-west-2.elb.example.org",
        device: "macbook",
        at: Date.now() - 6e5,
        blocked: false,
        hits: 2,
        reasons: ["allowlist"],
      },
    ],
    next: null,
  },
};
let fails = 0;
for (const colorScheme of ["light", "dark"])
  for (const width of [1440, 768, 390]) {
    const p = await browser.newPage({ colorScheme, viewport: { width, height: 900 } });
    p.setDefaultTimeout(3000);
    p.on("pageerror", (e) => {
      console.log("error", e.message.slice(0, 200));
      fails++;
    });
    await p.route("**/*", async (r) => {
      const { pathname: path } = new URL(r.request().url());
      if (path === "/rpc/settings/update")
        return r.fulfill({ json: { json: { ...fixtures["settings/get"], ...r.request().postDataJSON().json } } });
      if (path.startsWith("/rpc/")) return r.fulfill({ json: { json: fixtures[path.slice(5)] } });
      if (path.startsWith("/cdn-cgi/")) return r.fulfill({ json: { name: "Alex" } });
      if (path.startsWith("/assets/"))
        return r.fulfill({ path: ".cloudflare/output/v1/workers/default/assets" + path });
      if (path.includes("icon") || r.request().url().includes("nxdns.test")) return r.abort();
      return r.fulfill({ path: ".cloudflare/output/v1/workers/default/assets/index.html" });
    });
    for (const [path, label] of Object.entries({
      analytics: "Queries",
      logs: "ads.example.org",
      blocklists: "Example filter",
      rules: "docs.example.org",
      settings: "DNS resolution",
    })) {
      await p.goto("https://dashboard.test/" + path);
      try {
        await p.getByText(label, { exact: true }).first().waitFor({ timeout: 2600 });
        if (path === "analytics") {
          await p.getByText("Using nxdns").waitFor();
          await p.getByText("Up to date", { exact: true }).waitFor();
          if (width > 540) await p.getByText("· macbook").waitFor();
          const title = await p.getByRole("heading", { name: "Overview" }).boundingBox();
          const retry = await p.getByRole("button", { name: "Check again" }).boundingBox();
          if (!title || !retry || Math.abs(title.y - retry.y) > 10)
            throw new Error("DNS indicator wrapped below the title");
          if (width === 390 && colorScheme === "dark") {
            const probe = "**/rpc/devices/probe";
            await p.route(probe, (r) => r.fulfill({ json: { json: { device: null } } }));
            await p.getByRole("button", { name: "Check again" }).click();
            await p.getByText("nxdns not detected").waitFor();
            await p.getByRole("link", { name: "nxdns not detected" }).waitFor();
            await p.unroute(probe);
            await p.route(probe, (r) => r.abort());
            await p.getByRole("button", { name: "Check again" }).click();
            await p.getByText("Check failed").waitFor();
            await p.unroute(probe);
            await p.getByRole("button", { name: "Check again" }).click();
            await p.getByText("Using nxdns").waitFor();
          }
        }
        if (path === "settings") {
          if (await p.getByRole("button", { name: "Check again" }).count())
            throw new Error("Connection check belongs on Overview");

          await p.getByRole("combobox", { name: "Upstream resolver" }).click();
          await p.getByRole("option", { name: "Cloudflare" }).click();
          await p.getByText("Saved for all devices.", { exact: true }).waitFor();
          await p.getByRole("combobox", { name: "Upstream resolver" }).getByText("Cloudflare").waitFor();
          await p.getByRole("button", { name: "iphone", exact: true }).waitFor();
          for (const device of fixtures["devices/all"]) {
            const link = p.getByRole("link", { name: "Install Apple profile for " + device.name });
            if ((await link.getAttribute("href")) !== "/apple.mobileconfig?key=" + encodeURIComponent(device.key))
              throw new Error("Wrong profile link");
          }
          await p.getByRole("button", { name: "Add device" }).click();
          await p.getByLabel("Device name").fill("home-router");
          await p.keyboard.press("Escape");
          await p.getByLabel("Device name").waitFor({ state: "hidden" });
          await p.getByRole("button", { name: "iphone" }).click();
          await p.getByRole("button", { name: "Copy profile link" }).waitFor();
          if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth))
            throw new Error("Expanded device details overflow");
          await p.getByRole("button", { name: "iphone" }).click();
        }
        if (path === "rules") {
          await p.getByText("ads.example.org", { exact: true }).first().waitFor({ timeout: 1400 });
          await p.getByLabel("Domain", { exact: true }).fill("example.net");
          await p.getByRole("button", { name: "Block", exact: true }).waitFor({ timeout: 1400 });
          await p.getByLabel("Domain", { exact: true }).press("Enter");
          await p.getByText("Allowed", { exact: true }).first().waitFor({ timeout: 2000 });
        }
        if (path === "blocklists") {
          const search = p.getByLabel("Search lists");
          await search.fill("unknown");
          await p.getByText("No matching lists.").waitFor({ timeout: 2000 });
          await search.fill("");
          await p.getByText("Example filter", { exact: true }).first().waitFor({ timeout: 2000 });
          await p.getByText("Add list", { exact: true }).first().click();
          await p.getByText("HTTPS address").first().waitFor({ timeout: 1400 });
          await p.keyboard.press("Escape");
          await p.getByText("HTTPS address").first().waitFor({ state: "hidden", timeout: 2000 });
        }
        if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) {
          console.log("overflow", path, width);
          fails++;
        }
      } catch (error) {
        console.log(String(error).slice(0, 200));
        console.log(path, width, (await p.locator("body").innerText()).slice(0, 165));
        fails++;
      }
      if (process.env.SCREENSHOTS) await p.evaluate(() => document.fonts.ready.then(() => true));
      if (process.env.SCREENSHOTS)
        await p.screenshot({
          fullPage: true,
          path: process.env.SCREENSHOTS + "/" + path + width + colorScheme + ".png",
        });
    }
    await p.close();
  }
await browser.close();
console.log({ fails });
if (fails) process.exitCode = 1;
