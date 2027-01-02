import { implement } from "@orpc/server";
import { createRpcHandler, type RpcContext } from "@sphr2k/app-kit/server";
import {
  addOwnList,
  DownloadError,
  prepareBlocklist,
  readLists,
  refreshLists,
  removeOwnList,
  switchList,
} from "./blocklist";
import { contract } from "./contract";
import { decide } from "./decide";
import { addDevice, isDeviceName, listDevices, removeDevice } from "./devices";
import { toDomain } from "./domain";
import type { WorkerEnv } from "./env";
import { findProbe } from "./probe";
import { readSettings, saveSettings, setRule } from "./settings";
import { deviceActivity, logPage, summary } from "./stats";

const os = implement(contract).$context<RpcContext<WorkerEnv>>();

/** Runs `work`, and a list that cannot be downloaded becomes an error of the contract. */
async function withDownload<T>(work: Promise<T>, failed: (options: { message: string }) => Error): Promise<T> {
  try {
    return await work;
  } catch (error) {
    throw error instanceof DownloadError ? failed({ message: error.message }) : error;
  }
}

const rule = (kind: "allow" | "deny") =>
  os.rules[kind].handler(async ({ context: { env }, input, errors }) => {
    const domain = toDomain(input.domain);
    if (!domain) throw errors.INVALID_DOMAIN();
    const settings = await setRule(env, domain, kind);
    if (!settings) throw errors.RULES_FULL();
    return settings;
  });

const selection = (enabled: boolean) =>
  os.lists[enabled ? "enable" : "disable"].handler(async ({ context: { env }, input, errors }) => {
    const settings = await withDownload(switchList(env, input.id, enabled), errors.DOWNLOAD_FAILED);
    if (!settings) throw errors.UNKNOWN_LIST();
    return settings;
  });

const router = os.router({
  settings: {
    get: os.settings.get.handler(({ context }) => readSettings(context.env)),
    update: os.settings.update.handler(async ({ context: { env }, input }) =>
      saveSettings(env, { ...(await readSettings(env)), ...input }),
    ),
  },
  rules: {
    allow: rule("allow"),
    deny: rule("deny"),
    remove: os.rules.remove.handler(async ({ context: { env }, input, errors }) => {
      const domain = toDomain(input.domain);
      if (!domain) throw errors.INVALID_DOMAIN();
      return setRule(env, domain, null);
    }),
    test: os.rules.test.handler(async ({ context: { env }, input, errors }) => {
      const domain = toDomain(input.domain);
      if (!domain) throw errors.INVALID_DOMAIN();
      return { domain, ...(await decide(env, await readSettings(env), domain)) };
    }),
  },
  lists: {
    all: os.lists.all.handler(({ context }) => readLists(context.env)),
    enable: selection(true),
    disable: selection(false),
    add: os.lists.add.handler(async ({ context: { env }, input: { name, address }, errors }) => {
      const settings = await withDownload(addOwnList(env, name, address), errors.DOWNLOAD_FAILED);
      if (typeof settings === "string") throw errors[settings]();
      return settings;
    }),
    remove: os.lists.remove.handler(({ context, input, errors }) =>
      withDownload(removeOwnList(context.env, input.id), errors.DOWNLOAD_FAILED),
    ),
    refresh: os.lists.refresh.handler(({ context }) => refreshLists(context.env)),
  },
  devices: {
    all: os.devices.all.handler(({ context }) => listDevices(context.env)),
    add: os.devices.add.handler(async ({ context: { env }, input: { name }, errors }) => {
      if (!isDeviceName(name)) throw errors.INVALID_NAME();
      await withDownload(prepareBlocklist(env), errors.DOWNLOAD_FAILED);
      const key = await addDevice(env, name);
      if (!key) throw errors.NAME_TAKEN();
      return { name, key };
    }),
    remove: os.devices.remove.handler(({ context, input }) => removeDevice(context.env, input.name)),
    probe: os.devices.probe.handler(async ({ context, input }) => ({ device: await findProbe(context.env, input.id) })),
  },
  history: {
    deviceActivity: os.history.deviceActivity.handler(({ context }) => deviceActivity(context.env)),
    summary: os.history.summary.handler(({ context, input }) => summary(context.env, input.hours, input.device)),
    page: os.history.page.handler(({ context, input }) => logPage(context.env, input)),
  },
});

export const handleRpc = createRpcHandler(router);
