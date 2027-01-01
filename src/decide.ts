import { findInLists } from "./blocklist";
import { withParents } from "./domain";
import type { WorkerEnv } from "./env";
import type { Settings } from "./settings";

export interface Verdict {
  blocked: boolean;
  /** "allowlist", "denylist" or the ids of all lists that match. Empty if nothing matches. */
  reasons: string[];
  /** The domain that matches, the most specific one. */
  rule: string | null;
}

/** A rule matches its domain and all subdomains. */
export async function decide(env: WorkerEnv, settings: Settings, name: string): Promise<Verdict> {
  const names = [...withParents(name)];
  const allowed = names.find((domain) => settings.allow.includes(domain));
  if (allowed) return { blocked: false, reasons: ["allowlist"], rule: allowed };
  const denied = names.find((domain) => settings.deny.includes(domain));
  if (denied) return { blocked: true, reasons: ["denylist"], rule: denied };
  const { reasons, rule } = await findInLists(env, name, settings.lists);
  return { blocked: rule !== null, reasons, rule };
}
