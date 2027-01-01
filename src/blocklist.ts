import { Cached } from "./cached";
import catalog from "./catalog.json";
import { withParents } from "./domain";
import type { WorkerEnv } from "./env";

/**
 * All enabled lists in one text: `domain<TAB>sum` per line, sorted by domain. The sum adds the bits of the lists that
 * contain the domain. It stays one string, because parsing it at a cold start would cost too much time and memory.
 */
export const BLOCKLIST_PREFIX = "blocklist:";

export const sumOfBits = (ids: string[]): number =>
  catalog.reduce((sum, { id, bit }) => (ids.includes(id) ? sum + bit : sum), 0);

/** The sum of exactly this domain, or 0. */
export function findSum(text: string, domain: string): number {
  let low = 0;
  let high = text.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    // A newline belongs to the line that it ends.
    const start = text.lastIndexOf("\n", middle - 1) + 1;
    const newline = text.indexOf("\n", middle);
    const end = newline < 0 ? text.length : newline;
    const tab = text.indexOf("\t", start);
    const found = text.slice(start, tab);
    if (found === domain) return Number(text.slice(tab + 1, end));
    if (found < domain) low = end + 1;
    else high = start;
  }
  return 0;
}

/** Only the file in use, as two of them would take much memory. */
let current: { sum: number; file: Cached<string | null> } | undefined;

function use(sum: number): Cached<string | null> {
  const file = new Cached((env) => env.STORE.get(BLOCKLIST_PREFIX + sum), 30 * 60_000);
  current = { sum, file };
  return file;
}

/** Puts a new file to use in this isolate. */
export const useBlocklist = (sum: number, text: string): void => use(sum).set(text);

async function load(env: WorkerEnv, sum: number): Promise<string> {
  const file = current?.sum === sum ? current.file : use(sum);
  const text = await file.get(env).catch((error: unknown) => console.error("Blocklist", error));
  if (text != null) return text;
  // The file is missing. Names resolve unblocked, and the next query tries again.
  if (current?.file === file) current = undefined;
  return "";
}

/** The ids of all given lists that contain the name or a parent of it, and the most specific domain that matches. */
export async function findInLists(env: WorkerEnv, name: string, ids: string[]) {
  const enabled = sumOfBits(ids);
  let sum = 0;
  let rule: string | null = null;
  const text = enabled ? await load(env, enabled) : "";
  for (const domain of withParents(name)) {
    const found = findSum(text, domain) & enabled;
    if (found) rule ??= domain;
    sum |= found;
  }
  return { reasons: catalog.filter(({ bit }) => sum & bit).map(({ id }) => id), rule };
}
