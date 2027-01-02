import { oc } from "@orpc/contract";
import { z } from "zod";

/**
 * Everything that the dashboard can ask of the Worker. The Worker, the dashboard and the tests share this definition.
 * It imports nothing of the Worker, so that the browser can use it.
 */

const settings = z.object({
  /** Ids in the order of the catalog. */
  lists: z.array(z.string()),
  allow: z.array(z.string()),
  deny: z.array(z.string()),
  blockMode: z.enum(["null-ip", "nxdomain"]),
  upstream: z.enum(["cloudflare", "google", "quad9", "adguard"]),
});
export type Settings = z.infer<typeof settings>;

const verdict = z.object({
  blocked: z.boolean(),
  /** "allowlist", "denylist" or the ids of all lists that match. Empty if nothing matches. */
  reasons: z.array(z.string()),
  /** The domain that matches, the most specific one. */
  rule: z.string().nullable(),
});
export type Verdict = z.infer<typeof verdict>;

const listMeta = z.object({
  id: z.string(),
  count: z.number(),
  bytes: z.number(),
  /** The first 16 hex digits of the SHA-256 of the stored text. */
  version: z.string(),
  updatedAt: z.string(),
});
export type ListMeta = z.infer<typeof listMeta>;

const list = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  website: z.string(),
  /** Added by address, and not in the catalog. */
  own: z.boolean(),
  /** Null until the first download. */
  meta: listMeta.nullable(),
});
export type List = z.infer<typeof list>;

const device = z.object({
  name: z.string(),
  /** The last part of its address. */
  key: z.string(),
});
export type Device = z.infer<typeof device>;

const hits = z.array(z.object({ name: z.string(), hits: z.number() }));
const counts = { total: z.number(), blocked: z.number() };
const summary = z.object({
  /** `hour` counts the hours since 1970. Hours without queries are missing. */
  series: z.array(z.object({ hour: z.number(), ...counts })),
  devices: hits,
  allowed: hits,
  blocked: hits,
  reasons: hits,
  roots: hits,
});
export type Summary = z.infer<typeof summary>;

const logRow = z.object({
  /** Start of the minute, in milliseconds since 1970. */
  at: z.number(),
  device: z.string(),
  domain: z.string(),
  reasons: z.array(z.string()),
  blocked: z.boolean(),
  hits: z.number(),
});
export type LogRow = z.infer<typeof logRow>;

const logFilter = z.object({ blocked: z.boolean(), search: z.string(), device: z.string() }).partial();
export type LogFilter = z.infer<typeof logFilter>;
/** Older queries than this many rows cannot be reached. */
const MAX_OFFSET = 10_000;

const withDomain = oc
  .errors({ INVALID_DOMAIN: { message: "The domain is invalid" } })
  // What a person types or pastes, such as an address.
  .input(z.object({ domain: z.string() }));
const rule = withDomain.errors({ RULES_FULL: { message: "The list is full" } }).output(settings);

const withDownload = oc.errors({ DOWNLOAD_FAILED: {} });
const ofList = withDownload
  .errors({ UNKNOWN_LIST: { message: "There is no such list" } })
  .input(z.object({ id: z.string() }))
  .output(settings);

export const contract = {
  settings: {
    get: oc.output(settings),
    update: oc.input(settings.pick({ blockMode: true, upstream: true }).partial()).output(settings),
  },
  /** Allowlist and denylist. A domain is on one of them at most. */
  rules: {
    allow: rule,
    deny: rule,
    remove: withDomain.output(settings),
    /** What happens to a query for this domain. */
    test: withDomain.output(verdict.extend({ domain: z.string() })),
  },
  lists: {
    all: oc.output(z.array(list)),
    /** The first time, the Worker downloads the list before it answers. */
    enable: ofList,
    disable: ofList,
    /** Adds a list from any address. It counts until it is removed. */
    add: withDownload
      .errors({
        INVALID_NAME: { message: "Use a name with letters or digits, up to 64 characters" },
        INVALID_ADDRESS: { message: "Use an address that starts with https://" },
        NAME_TAKEN: { message: "There is already a list with this name" },
        TOO_MANY_LISTS: { message: "There is no room for another list" },
      })
      .input(z.object({ name: z.string(), address: z.string() }))
      .output(settings),
    remove: withDownload.input(z.object({ id: z.string() })).output(settings),
    refresh: oc.output(
      z.object({
        updated: z.array(z.string()),
        unchanged: z.array(z.string()),
        failed: z.array(z.object({ id: z.string(), error: z.string() })),
      }),
    ),
  },
  devices: {
    all: oc.output(z.array(device)),
    add: withDownload
      .errors({
        INVALID_NAME: { message: "Use up to 32 lowercase letters, digits and hyphens" },
        NAME_TAKEN: { message: "There is already a device with this name" },
      })
      .input(z.object({ name: z.string() }))
      .output(device),
    remove: oc.input(z.object({ name: z.string() })),
    /** The device that has looked up `<id>.nxdns.test` in the last minute. */
    probe: oc.input(z.object({ id: z.uuid() })).output(z.object({ device: z.string().nullable() })),
  },
  /** What devices have asked. Not called "log", because filter lists of ad blockers contain `/rpc/log/`. */
  history: {
    deviceActivity: oc.output(z.array(z.object({ name: z.string(), ...counts }))),
    summary: oc
      .input(z.object({ hours: z.number().int().min(1).max(2160), device: z.string().optional() }))
      .output(summary),
    /** `next` is the offset of the next page, or null at the end. */
    page: oc
      .input(logFilter.extend({ offset: z.number().int().min(0).max(MAX_OFFSET).default(0) }))
      .output(z.object({ rows: z.array(logRow), next: z.number().max(MAX_OFFSET).nullable() })),
  },
};
