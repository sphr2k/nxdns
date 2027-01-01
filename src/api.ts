import { onError, ORPCError, implement } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import catalog from "./catalog.json";
import { contract } from "./contract";
import { decide } from "./decide";
import { addDevice, isDeviceName, listDevices, removeDevice } from "./devices";
import { toDomain } from "./domain";
import type { WorkerEnv } from "./env";
import { DownloadError, prepareLists, readMeta, refreshLists } from "./lists";
import { findProbe } from "./probe";
import { readSettings, saveSettings, setRule } from "./settings";
import { logPage, summary } from "./stats";

const os = implement(contract).$context<{ env: WorkerEnv }>();

/** Makes sure that the blocklist of this selection exists. */
async function prepare(env: WorkerEnv, lists: string[], failed: (options: { message: string }) => Error) {
  try {
    await prepareLists(env, lists);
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

const selection = (kind: "enable" | "disable") =>
  os.lists[kind].handler(async ({ context: { env }, input, errors }) => {
    if (!catalog.some(({ id }) => id === input.id)) throw errors.UNKNOWN_LIST();
    const settings = await readSettings(env);
    const isWanted = (id: string) => (id === input.id ? kind === "enable" : settings.lists.includes(id));
    const lists = catalog.map(({ id }) => id).filter(isWanted);
    // Before the save, so that no query sees a selection without its blocklist.
    await prepare(env, lists, errors.DOWNLOAD_FAILED);
    return saveSettings(env, { ...settings, lists });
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
    all: os.lists.all.handler(async ({ context }) => {
      const meta = await readMeta(context.env);
      return catalog.map((list) => ({ ...list, meta: meta[list.id] ?? null }));
    }),
    enable: selection("enable"),
    disable: selection("disable"),
    refresh: os.lists.refresh.handler(async ({ context: { env } }) =>
      refreshLists(env, (await readSettings(env)).lists),
    ),
  },
  devices: {
    names: os.devices.names.handler(({ context }) => listDevices(context.env)),
    add: os.devices.add.handler(async ({ context: { env }, input: { name }, errors }) => {
      if (!isDeviceName(name)) throw errors.INVALID_NAME();
      await prepare(env, (await readSettings(env)).lists, errors.DOWNLOAD_FAILED);
      const key = await addDevice(env, name);
      if (!key) throw errors.NAME_TAKEN();
      return { key };
    }),
    remove: os.devices.remove.handler(({ context, input }) => removeDevice(context.env, input.name)),
    probe: os.devices.probe.handler(async ({ context, input }) => ({ device: await findProbe(context.env, input.id) })),
  },
  log: {
    summary: os.log.summary.handler(({ context, input }) => summary(context.env, input.hours, input.device)),
    page: os.log.page.handler(({ context, input }) => logPage(context.env, input)),
  },
});

/** The client learns only errors of the contract. Others become an "Internal server error". */
export const rpcHandler = new RPCHandler(router, {
  clientInterceptors: [onError((error) => void (error instanceof ORPCError || console.error(error)))],
});
