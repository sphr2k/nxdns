import { findInLists } from "./blocklist";
import type { Verdict } from "./contract";
import { withParents } from "./domain";
import type { WorkerEnv } from "./env";
import type { StoredSettings } from "./settings";

/** A rule matches its domain and all subdomains. */
export async function decide(env: WorkerEnv, settings: StoredSettings, name: string): Promise<Verdict> {
  const names = [...withParents(name)];
  const allowed = names.find((domain) => settings.allow.includes(domain));
  if (allowed) return { blocked: false, reasons: ["allowlist"], rule: allowed };
  const denied = names.find((domain) => settings.deny.includes(domain));
  if (denied) return { blocked: true, reasons: ["denylist"], rule: denied };
  const { reasons, rule } = await findInLists(env, name, settings);
  return { blocked: rule !== null, reasons, rule };
}
