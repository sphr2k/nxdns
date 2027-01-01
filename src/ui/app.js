import {
  areaChart,
  badge,
  button as plainButton,
  el,
  favicon,
  fill,
  iconButton,
  item,
  menu,
  menuItem,
} from "./components";
import "./styles.css";
import { rootDomain } from "../root-domain";

const $ = (id) => document.getElementById(id);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
let settings;
let listNames = {};

const dark = matchMedia("(prefers-color-scheme: dark)");
const applyTheme = () => document.documentElement.classList.toggle("dark", dark.matches);
dark.addEventListener("change", applyTheme);
applyTheme();

function toast(category, title, description) {
  // An open dialog covers the page. The popover that is shown last lies above the dialog.
  $("toaster").hidePopover();
  $("toaster").showPopover();
  $("toaster").toast({ category, title, description });
}

/** Runs `work` with the button off and shows what goes wrong. */
async function run(button, work) {
  if (button) button.disabled = true;
  try {
    await work();
  } catch (error) {
    toast("error", "That did not work", error.message);
  } finally {
    if (button) button.disabled = false;
  }
}

/** Runs `work` when the form is sent. */
function onSubmit(form, work) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void run(event.submitter, work);
  });
}

async function api(method, path, body) {
  // With this header, Access answers 401 instead of redirecting to the login.
  const headers = { "x-requested-with": "XMLHttpRequest", ...(body && { "content-type": "application/json" }) };
  const response = await fetch(path, { method, headers, ...(body && { body: JSON.stringify(body) }) });
  if (response.status === 401) throw new Error("You are not signed in. Reload the page.");
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}

const number = (n) => new Intl.NumberFormat("en").format(n);
const ago = (time) => {
  const minutes = Math.round((Date.now() - time) / 60_000);
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (minutes < 60) return format.format(-minutes, "minute");
  if (minutes < 1440) return format.format(-Math.round(minutes / 60), "hour");
  return format.format(-Math.round(minutes / 1440), "day");
};

/** A button that is off while its work runs. */
function button(label, work, variant) {
  const node = plainButton(label, () => run(node, work), variant);
  return node;
}

async function start() {
  settings = await api("GET", "/api/settings");
  const lists = await api("GET", "/api/lists");
  listNames = Object.fromEntries(lists.map(({ id, name }) => [id, name]));
  $("app").hidden = false;
  const tab = $(`tab-${location.hash.slice(1)}`);
  (tab ?? $("tab-devices")).click();
}

const panels = {
  devices: renderDevices,
  blocklists: renderLists,
  allow: () => renderDomains("allow"),
  deny: () => renderDomains("deny"),
  analytics: renderAnalytics,
  logs: () => renderLogs(),
  settings: renderSettings,
};

/** Name of the device whose address this browser uses for DNS. */
async function findConnection() {
  // KV can take a moment, so a miss gets a second try with a new name.
  for (let attempt = 0; attempt < 2; attempt++) {
    const id = crypto.randomUUID();
    // The name does not exist. Only the lookup matters.
    await fetch(`https://${id}.nxdns.test/`, { signal: AbortSignal.timeout(5000) }).catch(() => {});
    const { device } = await api("GET", `/api/probe?id=${id}`);
    if (device) return device;
  }
  return null;
}

function showConnection(state, title, text) {
  $("connection").querySelector(".status-dot").dataset.state = state;
  $("connection").querySelector("h2").textContent = title;
  $("connection").querySelector("p").textContent = text;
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
    showConnection("", "The connection could not be checked.", error.message);
  } finally {
    checking = false;
  }
}
showConnection("", "Checking the connection…", "");

async function renderDevices() {
  void renderConnection();
  const names = await api("GET", "/api/devices");
  fill(
    $("device-list"),
    names.map((name) => item({ title: name, actions: [button("Remove", () => removeDevice(name))] })),
    "No devices yet.",
  );
}

async function removeDevice(name) {
  $("ask-title").textContent = `Remove ${name}?`;
  $("ask").returnValue = "";
  $("ask").showModal();
  await new Promise((resolve) => $("ask").addEventListener("close", resolve, { once: true }));
  if ($("ask").returnValue !== "yes") return;
  await api("DELETE", `/api/devices?name=${encodeURIComponent(name)}`);
  await renderDevices();
}

/** One list with what is known about it. */
function listItem({ id, name, description, website, meta }, action) {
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

let catalog = [];
const isNative = ({ id }) => id.startsWith("native-");

async function renderLists() {
  catalog = await api("GET", "/api/lists");
  const rows = (native) =>
    catalog
      .filter((list) => isNative(list) === native && settings.lists.includes(list.id))
      .map((list) => {
        const remove = iconButton("close", `Remove ${list.name}`, {
          onclick: () => run(remove, () => toggleList(list.id)),
        });
        return listItem(list, remove);
      });
  fill($("list-list"), rows(false), "No blocklist. Only the denylist blocks.");
  fill($("native-list"), rows(true), "Nothing added.");
}

async function toggleList(id) {
  const others = settings.lists.filter((other) => other !== id);
  // The first time, the Worker downloads the list before it answers.
  await save({ lists: settings.lists.includes(id) ? others : [...others, id] });
  await renderLists();
}

let pickNative = false;
function renderPicker() {
  const search = $("picker-q").value.trim().toLowerCase();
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

function openPicker(native) {
  pickNative = native;
  $("picker-title").textContent = native ? "Add native tracking" : "Add a blocklist";
  $("picker-q").value = "";
  renderPicker();
  $("picker").showModal();
}

async function save(change) {
  settings = await api("PUT", "/api/settings", change);
}

/** Puts a domain on one list and takes it off the other. */
async function addDomain(kind, domain) {
  const other = kind === "allow" ? "deny" : "allow";
  await save({ [kind]: [...settings[kind], domain], [other]: settings[other].filter((d) => d !== domain) });
}

async function renderDomains(kind) {
  const remove = async (domain) => {
    await save({ [kind]: settings[kind].filter((d) => d !== domain) });
    await renderDomains(kind);
  };
  fill(
    $$(`[data-list=${kind}]`)[0],
    settings[kind].map((domain) => item({ title: domain, actions: [button("Remove", () => remove(domain))] })),
    "Empty.",
  );
}

/** The registrable part of a domain stands out, as the rest is often random. */
function domainName(domain) {
  const root = rootDomain(domain);
  const rest = domain.slice(0, -root.length);
  return el("span", { class: "name" }, ...(rest ? [el("span", { class: "muted" }, rest)] : []), root);
}

const reasonName = (reason) =>
  ({ allowlist: "Allowlist", denylist: "Denylist" })[reason] ?? listNames[reason] ?? reason;
const reasonNames = (reasons) => reasons.map(reasonName).join(", ");

/** Fills the device filters and keeps what is selected. */
async function renderDeviceFilters() {
  const names = await api("GET", "/api/devices");
  for (const select of $$("[data-devices]")) {
    const { value } = select;
    select.replaceChildren(new Option("All devices", ""), ...names.map((name) => new Option(name, name)));
    select.value = names.includes(value) ? value : "";
  }
}

async function renderAnalytics() {
  await renderDeviceFilters();
  const hours = Number($("range").value);
  const query = new URLSearchParams({ hours, device: $("stats-device").value });
  const data = await busy($("analytics"), () => api("GET", `/api/stats?${query}`));
  const sum = (key) => data.series.reduce((total, row) => total + row[key], 0);
  const [total, blocked] = [sum("total"), sum("blocked")];
  $("total").textContent = number(total);
  $("blocked").textContent = number(blocked);
  $("share").textContent = `${(total ? (blocked / total) * 100 : 0).toFixed(1)}%`;
  drawChart(data.series, hours);
  const list = (id, rows, describe) =>
    fill(
      $(id),
      rows.map(({ name, hits }) =>
        item({ size: "xs", ...describe(name), actions: [el("span", { class: "muted" }, number(hits))] }),
      ),
      "No data yet.",
    );
  const domain = (name) => ({ media: favicon(rootDomain(name)), title: name });
  list("top-allowed", data.allowed, domain);
  list("top-blocked", data.blocked, (name) => ({ ...domain(name), accent: "destructive" }));
  list("top-reasons", data.reasons, (reason) => ({ title: reasonName(reason) }));
  list("top-devices", data.devices, (name) => ({ title: name }));
  list("top-roots", data.roots, (name) => ({ ...domain(name), title: domainName(`*.${name}`) }));
}

function drawChart(series, hours) {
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
  areaChart($("chart"), points, {
    total: { label: "All", color: "var(--chart-2)" },
    blocked: { label: "Blocked", color: "var(--destructive)" },
  });
}

/** Dims what is on the page while new data loads. */
async function busy(container, work) {
  container.setAttribute("aria-busy", "true");
  try {
    return await work();
  } finally {
    container.removeAttribute("aria-busy");
  }
}

const logKey = ({ at, device, domain, blocked, reasons }) => [at, device, domain, blocked, reasons].join(" ");

function logTime({ at, hits }) {
  const count = hits > 1 ? ` · ${number(hits)}×` : "";
  return el("time", { title: new Date(at).toLocaleString() }, ago(at) + count);
}

function logItem(row) {
  const act = (kind, label) => {
    const change = async () => {
      await addDomain(kind, row.domain);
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

const LOG_PAGE = 100;
const logRows = () => $$("#log-list > .item");

let logRequest = 0;
async function fetchLogs(offset) {
  const request = ++logRequest;
  const query = new URLSearchParams({
    q: $("logs-q").value,
    status: $("logs-blocked").ariaChecked === "true" ? "blocked" : "",
    device: $("logs-device").value,
    offset,
  });
  const rows = await api("GET", `/api/logs?${query}`);
  // Otherwise a newer request has taken over, for example with another filter.
  return request === logRequest ? rows : null;
}

async function renderLogs(more = false) {
  if (!more) await renderDeviceFilters();
  const rows = await busy($("log-list"), () => fetchLogs(more ? logRows().length : 0));
  if (!rows) return;
  if (more) $("log-list").append(...rows.map(logItem));
  else fill($("log-list"), rows.map(logItem), "Nothing found.");
  $("logs-footer").hidden = rows.length < LOG_PAGE;
  showLive();
}

/** The first page follows the log. Whoever reads older queries keeps them where they are. */
function showLive() {
  const live = logRows().length <= LOG_PAGE;
  const [dot, label] = $("logs-live").children;
  dot.dataset.state = live ? "on" : "";
  label.textContent = live ? "Live" : "Paused";
  return live;
}

async function followLogs() {
  const inUse = $("log-list").matches(":has([aria-expanded=true]), :focus-within, [aria-busy]");
  if (document.hidden || $("app").hidden || $("logs").hidden || inUse || !showLive()) return;
  const rows = await fetchLogs(0);
  if (!rows) return;
  // Known rows stay, so that their icons do not flicker.
  const known = new Map(logRows().map((node) => [node.dataset.key, node]));
  const nodes = rows.map((row) => {
    const node = known.get(logKey(row));
    node?.querySelector("time").replaceWith(logTime(row));
    return node ?? logItem(row);
  });
  fill($("log-list"), nodes, "Nothing found.");
  $("logs-footer").hidden = rows.length < LOG_PAGE;
}
// A failure shows as soon as somebody does something. The next round may work again.
setInterval(() => followLogs().catch(console.warn), 5000);

async function renderSettings() {
  for (const id of ["blockMode", "upstream"]) $(id).value = settings[id];
}

$("tabs").addEventListener("click", (event) => {
  const tab = event.target.closest("[role=tab]");
  if (!tab) return;
  const name = tab.getAttribute("aria-controls");
  history.replaceState(null, "", `#${name}`);
  void run(null, panels[name]);
});

// Back from the system settings, the profile can be there or gone.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !$("app").hidden && !$("devices").hidden) void renderConnection();
});

onSubmit($("device-form"), async () => {
  const name = $("device-name").value;
  const { key } = await api("POST", "/api/devices", { name });
  $("device-form").reset();
  $("added-title").textContent = `${name} added`;
  $("address").value = `${location.origin}/dns-query/${key}`;
  $("profile").href = `/apple.mobileconfig?key=${key}`;
  $("added").showModal();
  await renderDevices();
});
const copy = async (text) => {
  await navigator.clipboard.writeText(text);
  toast("success", "Copied");
};
$("copy").onclick = () => run($("copy"), () => copy($("address").value));
$("copy-profile").onclick = () => run($("copy-profile"), () => copy($("profile").href));
$("close").onclick = () => $("added").close();
$("added").addEventListener("close", () => {
  $("address").value = "";
  $("profile").removeAttribute("href");
});

onSubmit($("test-form"), async () => {
  const verdict = await api("GET", `/api/test?domain=${encodeURIComponent($("test-domain").value)}`);
  const why = verdict.rule ? `${reasonNames(verdict.reasons)}, rule ${verdict.rule}` : "on no list";
  const answer = verdict.blocked ? badge("Blocked", "destructive") : badge("Allowed", "secondary");
  $("test-result").parentElement.hidden = false;
  fill($("test-result"), [item({ title: verdict.domain, text: why, actions: [answer] })]);
});

for (const form of $$("form[data-add]")) {
  const kind = form.dataset.add;
  onSubmit(form, async () => {
    const before = settings[kind].length;
    await addDomain(kind, form.elements[0].value);
    if (settings[kind].length === before) throw new Error("The domain is invalid or already on the list");
    form.reset();
    await renderDomains(kind);
  });
}

$("add-list").onclick = () => openPicker(false);
$("add-native").onclick = () => openPicker(true);
$("picker-q").oninput = renderPicker;
$("picker-close").onclick = () => $("picker").close();

$("refresh-lists").onclick = () =>
  run($("refresh-lists"), async () => {
    const { updated, unchanged, failed } = await api("POST", "/api/lists/refresh");
    for (const { id, error } of failed) toast("error", `${id} is not updated`, error);
    if (!failed.length) toast("success", `${updated.length} lists changed, ${unchanged.length} did not`);
    await renderLists();
  });

for (const id of ["range", "stats-device"]) $(id).onchange = () => run(null, renderAnalytics);
onSubmit($("logs-form"), () => renderLogs());
$("logs-device").onchange = () => run(null, renderLogs);
// The menu itself has already changed the check mark.
$("logs-options").addEventListener("click", ({ target }) => {
  if (target.closest("#logs-blocked")) void run(null, renderLogs);
});
$("logs-more").onclick = () => run($("logs-more"), () => renderLogs(true));
onSubmit($("settings-form"), async () => {
  await save({
    blockMode: $("blockMode").value,
    upstream: $("upstream").value,
  });
  toast("success", "Saved");
});

void run(null, start);
