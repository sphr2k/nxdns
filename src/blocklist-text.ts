import { isDomain, withParents } from "./domain";

/**
 * The text of a blocklist: `domain<TAB>sum` per line, sorted by domain. The sum adds the bits of the lists that contain
 * the domain. It stays one string, because parsing it at a cold start would cost too much time and memory.
 */

function* linesOf(text: string): Generator<string, undefined> {
  for (let start = 0; start < text.length;) {
    const newline = text.indexOf("\n", start);
    const end = newline < 0 ? text.length : newline;
    if (end > start) yield text.slice(start, end);
    start = end + 1;
  }
}

const LOCAL_RE = /\.local(?:host|domain)?$/;

/** The domain in `a.com`, `*.a.com`, `0.0.0.0 a.com` or `||a.com^`, the usual formats of lists. */
const unwrap = (entry: string) =>
  entry
    .replace(/^(?:0\.0\.0\.0|127\.0\.0\.1)\s+/, "")
    .replace(/^\|\|(.+)\^$/, "$1")
    .replace(/^\*\./, "");

/** The domains of a downloaded list, sorted, without those that a parent in the same list covers. */
export function parseList(text: string): string[] {
  const domains = new Set<string>();
  for (const line of linesOf(text)) {
    const domain = unwrap(line.replace(/#.*/, "").trim().toLowerCase());
    if (isDomain(domain) && !LOCAL_RE.test(domain)) domains.add(domain);
  }
  const isCovered = (domain: string) =>
    withParents(domain)
      .drop(1)
      .some((parent) => domains.has(parent));
  return [...domains].filter((domain) => !isCovered(domain)).sort();
}

/** Merges lists from `parseList`, one domain per line, into the text of a blocklist. */
export function mergeLists(lists: { bit: number; text: string }[]): string {
  const sources = lists.map(({ bit, text }) => {
    const lines = linesOf(text);
    return { bit, lines, domain: lines.next().value };
  });
  const chunks: string[] = [];
  let lines: string[] = [];
  for (;;) {
    let first: string | undefined;
    for (const { domain } of sources) {
      if (domain !== undefined && (first === undefined || domain < first)) first = domain;
    }
    if (first === undefined) break;
    let sum = 0;
    for (const source of sources) {
      if (source.domain !== first) continue;
      sum += source.bit;
      source.domain = source.lines.next().value;
    }
    lines.push(`${first}\t${sum}`);
    // Joined early, so that the lines do not pile up in memory.
    if (lines.length === 4096) {
      chunks.push(lines.join("\n"));
      lines = [];
    }
  }
  if (lines.length) chunks.push(lines.join("\n"));
  return chunks.join("\n");
}

/** The sum of exactly this domain in the text of a blocklist, or 0. */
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
