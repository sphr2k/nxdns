import {
  areaChart,
  badge,
  button as plainButton,
  el,
  favicon,
  fill,
  iconButton,
  item,
  type ItemOptions,
  menu,
  menuItem,
} from "./components";
import "./styles.css";
import { createClient } from "../client";
import type { List, LogFilter, LogRow, Settings, Summary } from "../contract";
import { rootDomain } from "../root-domain";

/** The element of index.html with this id. */
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const $$ = <T extends HTMLElement = HTMLElement>(selector: string) => [...document.querySelectorAll<T>(selector)];
const field = (id: string) => $<HTMLInputElement | HTMLSelectElement>(id);
const dialog = (id: string) => $<HTMLDialogElement>(id);
let settings: Settings;
let listNames: Record<string, string> = {};

const api = createClient({
  fetch: async (url, init) => {
    const headers = new Headers(init.headers);
    // With this header, Access answers 401 instead of redirecting to the login.
    headers.set("x-requested-with", "XMLHttpRequest");
    const response = await fetch(url, { ...init, headers });
    if (response.status === 401) throw new Error("You are not signed in. Reload the page.");
    return response;
  },
});

const dark = matchMedia("(prefers-color-scheme: dark)");
const applyTheme = () => document.documentElement.classList.toggle("dark", dark.matches);
dark.addEventListener("change", applyTheme);
applyTheme();

type Toaster = HTMLElement & { toast(options: { category: string; title: string; description?: string }): void };

function toast(category: "success" | "error", title: string, description?: string) {
  const toaster = $<Toaster>("toaster");
  // An open dialog covers the page. The popover that is shown last lies above the dialog.
  toaster.hidePopover();
  toaster.showPopover();
  toaster.toast({ category, title, description });
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Runs `work` with the button off and shows what goes wrong. */
async function run(button: HTMLButtonElement | null, work: () => unknown) {
  if (button) button.disabled = true;
  try {
    await work();
  } catch (error) {
    toast("error", "That did not work", messageOf(error));
  } finally {
    if (button) button.disabled = false;
  }
}

/** Runs `work` when the form is sent. */
function onSubmit(form: HTMLElement, work: () => unknown) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void run(event.submitter as HTMLButtonElement | null, work);
  });
}

const number = (n: number) => new Intl.NumberFormat("en").format(n);
const ago = (time: number) => {
  const minutes = Math.round((Date.now() - time) / 60_000);
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (minutes < 60) return format.format(-minutes, "minute");
  if (minutes < 1440) return format.format(-Math.round(minutes / 60), "hour");
  return format.format(-Math.round(minutes / 1440), "day");
};

/** A button that is off while its work runs. */
function button(label: string, work: () => unknown, variant?: string) {
  const node: HTMLButtonElement = plainButton(label, () => run(node, work), variant);
  return node;
}

async function start() {
  settings = await api.settings.get();
  const lists = await api.lists.all();
  listNames = Object.fromEntries(lists.map(({ id, name }) => [id, name]));
  $("app").hidden = false;
  const tab = $(`tab-${location.hash.slice(1)}`);
  (tab ?? $("tab-devices")).click();
}

const panels: Record<string, () => unknown> = {
  devices: renderDevices,
  blocklists: renderLists,
  allow: () => renderDomains("allow"),
  deny: () => renderDomains("deny"),
  analytics: renderAnalytics,
  logs: renderLogs,
  settings: renderSettings,
};

/** Name of the device whose address this browser uses for DNS. */
async function findConnection() {
  // KV can take a moment, so a miss gets a second try with a new name.
  for (let attempt = 0; attempt < 2; attempt++) {
    const id = crypto.randomUUID();
    // The name does not exist. Only the lookup matters.
    await fetch(`https://${id}.nxdns.test/`, { signal: AbortSignal.timeout(5000) }).catch(() => {});
    const { device } = await api.devices.probe({ id });
    if (device) return device;
  }
  return null;
}

function showConnection(state: "on" | "off" | "", title: string, text: string) {
  const find = (selector: string) => $("connection").querySelector<HTMLElement>(selector)!;
  find(".status-dot").dataset.state = state;
  find("h2").textContent = title;
  find("p").textContent = text;
}

let checking = false;
async function renderConnection() {
  if (checking) return;
  checking = true;
  try {
    const device = await findConnection();
    if (device) showConnection("on", "This device is using nxdns.", `It is connected as “${device}”.`);
    else {
      showConnection(
        "off",
        "This device is not using nxdns.",
        "Install a profile, or turn off secure DNS in the browser if it uses a provider of its own.",
      );
    }
  } catch (error) {
    showConnection("", "The connection could not be checked.", messageOf(error));
  } finally {
    checking = false;
  }
}
showConnection("", "Checking the connection…", "");

async function renderDevices() {
  void renderConnection();
  const names = await api.devices.names();
  fill(
    $("device-list"),
    names.map((name) => item({ title: name, actions: [button("Remove", () => removeDevice(name))] })),
    "No devices yet.",
  );
}

async function removeDevice(name: string) {
  $("ask-title").textContent = `Remove ${name}?`;
  const ask = dialog("ask");
  ask.returnValue = "";
  ask.showModal();
  await new Promise((resolve) => ask.addEventListener("close", resolve, { once: true }));
  if (ask.returnValue !== "yes") return;
  await api.devices.remove({ name });
  await renderDevices();
}

/** One list with what is known about it. */
function listItem({ id, name, description, website, meta }: List, action: Node) {
  const state = meta
    ? `${number(meta.count)} entries • Updated ${ago(Date.parse(meta.updatedAt))}`
    : "Not downloaded yet";
  return item({
    title: name,
    text: description,
    details: [el("a", { href: website, target: "_blank", rel: "noreferrer" }, website.slice(8)), ` • ${state}`],
    actions: [action],
    accent: settings.lists.includes(id) ? "primary" : undefined,
  });
}

let catalog: List[] = [];
const isNative = ({ id }: List) => id.startsWith("native-");

async function renderLists() {
  catalog = await api.lists.all();
  const rows = (native: boolean) =>
    catalog
      .filter((list) => isNative(list) === native && settings.lists.includes(list.id))
      .map((list) => {
        const remove: HTMLButtonElement = iconButton("close", `Remove ${list.name}`, {
          onclick: () => run(remove, () => toggleList(list.id)),
        });
        return listItem(list, remove);
      });
  fill($("list-list"), rows(false), "No blocklist. Only the denylist blocks.");
  fill($("native-list"), rows(true), "Nothing added.");
}

async function toggleList(id: string) {
  settings = await api.lists[settings.lists.includes(id) ? "disable" : "enable"]({ id });
  await renderLists();
}

let pickNative = false;
function renderPicker() {
  const search = field("picker-q").value.trim().toLowerCase();
  const rows = catalog
    .filter((list) => isNative(list) === pickNative)
    .filter(({ name, description }) => `${name} ${description}`.toLowerCase().includes(search))
    .map((list) => {
      const active = settings.lists.includes(list.id);
      const change = async () => {
        await toggleList(list.id);
        renderPicker();
      };
      const action = button(active ? "Remove" : "Add", change, active ? "destructive" : "primary");
      return listItem(list, action);
    });
  fill($("picker-list"), rows, "Nothing found.");
}

function openPicker(native: boolean) {
  pickNative = native;
  $("picker-title").textContent = native ? "Add native tracking" : "Add a blocklist";
  field("picker-q").value = "";
  renderPicker();
  dialog("picker").showModal();
}

async function renderDomains(kind: "allow" | "deny") {
  const remove = async (domain: string) => {
    settings = await api.rules.remove({ domain });
    await renderDomains(kind);
  };
  fill(
    $(`${kind}-list`),
    settings[kind].map((domain) => item({ title: domain, actions: [button("Remove", () => remove(domain))] })),
    "Empty.",
  );
}

/** The registrable part of a domain stands out, as the rest is often random. */
function domainName(domain: string) {
  const root = rootDomain(domain);
  const rest = domain.slice(0, -root.length);
  return el("span", { class: "name" }, ...(rest ? [el("span", { class: "muted" }, rest)] : []), root);
}

const reasonName = (reason: string) =>
  ({ allowlist: "Allowlist", denylist: "Denylist", ...listNames })[reason] ?? reason;
const reasonNames = (reasons: string[]) => reasons.map(reasonName).join(", ");

/** Fills the device filters and keeps what is selected. */
async function renderDeviceFilters() {
  const names = await api.devices.names();
  for (const select of $$<HTMLSelectElement>("[data-devices]")) {
    const { value } = select;
    select.replaceChildren(new Option("All devices", ""), ...names.map((name) => new Option(name, name)));
    select.value = names.includes(value) ? value : "";
  }
}

/** Statistics that are less than a minute old, by device and period. Their queries are the expensive ones. */
const summaries = new Map<string, { at: number; data: Promise<Summary> }>();

function loadSummary(hours: number, device: string): Promise<Summary> {
  const key = `${device} ${hours}`;
  const known = summaries.get(key);
  if (known && Date.now() - known.at < 60_000) return known.data;
  const data = api.log.summary({ hours, device: device || undefined });
  summaries.set(key, { at: Date.now(), data });
  data.catch(() => summaries.delete(key));
  return data;
}

async function renderAnalytics() {
  await renderDeviceFilters();
  const hours = Number(field("range").value);
  const data = await busy($("analytics"), () => loadSummary(hours, field("stats-device").value));
  const sum = (key: "total" | "blocked") => data.series.reduce((total, row) => total + row[key], 0);
  const [total, blocked] = [sum("total"), sum("blocked")];
  $("total").textContent = number(total);
  $("blocked").textContent = number(blocked);
  $("share").textContent = `${(total ? (blocked / total) * 100 : 0).toFixed(1)}%`;
  drawChart(data.series, hours);
  const list = (id: string, rows: Summary["devices"], describe: (name: string) => ItemOptions) =>
    fill(
      $(id),
      rows.map(({ name, hits }) =>
        item({ size: "xs", ...describe(name), actions: [el("span", { class: "muted" }, number(hits))] }),
      ),
      "No data yet.",
    );
  const domain = (name: string): ItemOptions => ({ media: favicon(rootDomain(name)), title: name });
  list("top-allowed", data.allowed, domain);
  list("top-blocked", data.blocked, (name) => ({ ...domain(name), accent: "destructive" }));
  list("top-reasons", data.reasons, (reason) => ({ title: reasonName(reason) }));
  list("top-devices", data.devices, (name) => ({ title: name }));
  list("top-roots", data.roots, (name) => ({ ...domain(name), title: domainName(`*.${name}`) }));
}

function drawChart(series: Summary["series"], hours: number) {
  const daily = hours > 48;
  const size = daily ? 24 : 1;
  const now = Math.floor(Date.now() / 3_600_000);
  const format = new Intl.DateTimeFormat("en", daily ? { day: "numeric", month: "short" } : { timeStyle: "short" });
  const points = Array.from({ length: hours / size }, (_, i) => ({
    label: format.format((now - (hours / size - 1 - i) * size) * 3_600_000),
    total: 0,
    blocked: 0,
  }));
  for (const row of series) {
    const point = points[points.length - 1 - Math.floor((now - row.hour) / size)];
    if (!point) continue;
    point.total += row.total;
    point.blocked += row.blocked;
  }
  areaChart($<HTMLCanvasElement>("chart"), points, {
    total: { label: "All", color: "var(--chart-2)" },
    blocked: { label: "Blocked", color: "var(--destructive)" },
  });
}

/** Dims what is on the page while new data loads. */
async function busy<T>(container: HTMLElement, work: () => Promise<T>): Promise<T> {
  container.setAttribute("aria-busy", "true");
  try {
    return await work();
  } finally {
    container.removeAttribute("aria-busy");
  }
}

const logKey = ({ at, device, domain, blocked, reasons }: LogRow) => [at, device, domain, blocked, reasons].join(" ");

function logTime({ at, hits }: LogRow) {
  const count = hits > 1 ? ` · ${number(hits)}×` : "";
  return el("time", { title: new Date(at).toLocaleString() }, ago(at) + count);
}

function logItem(row: LogRow) {
  const act = (kind: "allow" | "deny", label: string) => {
    const change = async () => {
      settings = await api.rules[kind]({ domain: row.domain });
      toast("success", `${row.domain} is on the ${kind}list`);
    };
    return menuItem(label, () => run(null, change));
  };
  const node = item({
    size: "xs",
    media: favicon(rootDomain(row.domain)),
    title: domainName(row.domain),
    text: reasonNames(row.reasons),
    aside: [row.device, logTime(row)],
    actions: [menu(`Actions for ${row.domain}`, act("deny", "Block"), act("allow", "Allow"))],
    accent: row.blocked ? "destructive" : undefined,
  });
  node.dataset.key = logKey(row);
  return node;
}

const logRows = () => $$("#log-list > .item");
const logFilter = (): LogFilter => ({
  search: field("logs-q").value,
  blocked: $("logs-blocked").ariaChecked === "true" || undefined,
  device: field("logs-device").value,
});

/** Offset of the next page of the log. */
let nextLogs: number | null = null;
/** The first page follows the log. Whoever reads older queries keeps them where they are. */
let logsLive = true;
let logRequest = 0;

async function fetchLogs(offset = 0) {
  const request = ++logRequest;
  const page = await api.log.page({ ...logFilter(), offset });
  // Otherwise a newer request has taken over, for example with another filter.
  if (request !== logRequest) return null;
  nextLogs = page.next;
  $("logs-footer").hidden = nextLogs === null;
  return page.rows;
}

async function renderLogs() {
  await renderDeviceFilters();
  const rows = await busy($("log-list"), () => fetchLogs());
  if (!rows) return;
  fill($("log-list"), rows.map(logItem), "Nothing found.");
  showLive(true);
}

async function renderMoreLogs() {
  if (nextLogs === null) return;
  const offset = nextLogs;
  const rows = await busy($("log-list"), () => fetchLogs(offset));
  if (!rows) return;
  $("log-list").append(...rows.map(logItem));
  showLive(false);
}

function showLive(live: boolean) {
  logsLive = live;
  $("logs-live").querySelector<HTMLElement>(".status-dot")!.dataset.state = live ? "on" : "";
  $("logs-live").lastElementChild!.textContent = live ? "Live" : "Paused";
}

async function followLogs() {
  const inUse = $("log-list").matches(":has([aria-expanded=true]), :focus-within, [aria-busy]");
  if (document.hidden || $("app").hidden || $("logs").hidden || inUse || !logsLive) return;
  const rows = await fetchLogs();
  if (!rows) return;
  // Known rows stay, so that their icons do not flicker.
  const known = new Map(logRows().map((node) => [node.dataset.key, node]));
  const nodes = rows.map((row) => {
    const node = known.get(logKey(row));
    node?.querySelector("time")?.replaceWith(logTime(row));
    return node ?? logItem(row);
  });
  fill($("log-list"), nodes, "Nothing found.");
}
// A failure shows as soon as somebody does something. The next round may work again.
setInterval(() => followLogs().catch(console.warn), 5000);

async function renderSettings() {
  field("blockMode").value = settings.blockMode;
  field("upstream").value = settings.upstream;
}

$("tabs").addEventListener("click", (event) => {
  const tab = (event.target as Element).closest("[role=tab]");
  if (!tab) return;
  const name = tab.getAttribute("aria-controls")!;
  history.replaceState(null, "", `#${name}`);
  void run(null, panels[name]!);
});

// Back from the system settings, the profile can be there or gone.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !$("app").hidden && !$("devices").hidden) void renderConnection();
});

onSubmit($("device-form"), async () => {
  const name = field("device-name").value;
  const { key } = await api.devices.add({ name });
  $<HTMLFormElement>("device-form").reset();
  $("added-title").textContent = `${name} added`;
  field("address").value = `${location.origin}/dns-query/${key}`;
  $<HTMLAnchorElement>("profile").href = `/apple.mobileconfig?key=${key}`;
  dialog("added").showModal();
  await renderDevices();
});
const copy = async (text: string) => {
  await navigator.clipboard.writeText(text);
  toast("success", "Copied");
};
$("copy").onclick = () => run($<HTMLButtonElement>("copy"), () => copy(field("address").value));
$("copy-profile").onclick = () =>
  run($<HTMLButtonElement>("copy-profile"), () => copy($<HTMLAnchorElement>("profile").href));
$("close").onclick = () => dialog("added").close();
$("added").addEventListener("close", () => {
  field("address").value = "";
  $("profile").removeAttribute("href");
});

onSubmit($("test-form"), async () => {
  const verdict = await api.rules.test({ domain: field("test-domain").value });
  const why = verdict.rule ? `${reasonNames(verdict.reasons)}, rule ${verdict.rule}` : "on no list";
  const answer = verdict.blocked ? badge("Blocked", "destructive") : badge("Allowed", "secondary");
  $("test-result").parentElement!.hidden = false;
  fill($("test-result"), [item({ title: verdict.domain, text: why, actions: [answer] })]);
});

for (const kind of ["allow", "deny"] as const) {
  onSubmit($(`${kind}-form`), async () => {
    settings = await api.rules[kind]({ domain: field(`${kind}-domain`).value });
    $<HTMLFormElement>(`${kind}-form`).reset();
    await renderDomains(kind);
  });
}

$("add-list").onclick = () => openPicker(false);
$("add-native").onclick = () => openPicker(true);
$("picker-q").oninput = renderPicker;
$("picker-close").onclick = () => dialog("picker").close();

$("refresh-lists").onclick = () =>
  run($<HTMLButtonElement>("refresh-lists"), async () => {
    const { updated, unchanged, failed } = await api.lists.refresh();
    for (const { id, error } of failed) toast("error", `${id} is not updated`, error);
    if (!failed.length) toast("success", `${updated.length} lists changed, ${unchanged.length} did not`);
    await renderLists();
  });

for (const id of ["range", "stats-device"]) $(id).onchange = () => run(null, renderAnalytics);
onSubmit($("logs-form"), renderLogs);
$("logs-device").onchange = () => run(null, renderLogs);
// The menu itself has already changed the check mark.
$("logs-options").addEventListener("click", ({ target }) => {
  if ((target as Element).closest("#logs-blocked")) void run(null, renderLogs);
});
$("logs-more").onclick = () => run($<HTMLButtonElement>("logs-more"), renderMoreLogs);
onSubmit($("settings-form"), async () => {
  settings = await api.settings.update({
    blockMode: field("blockMode").value as Settings["blockMode"],
    upstream: field("upstream").value as Settings["upstream"],
  });
  toast("success", "Saved");
});

void run(null, start);
