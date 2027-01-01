/** At least two labels. The last one contains a letter, so that an IP address is no domain. */
const DOMAIN_RE = /^(?=.{1,253}$)(?:[a-z0-9_-]{1,63}\.)+(?=[^.]*[a-z])[a-z0-9-]{2,63}$/;

export const isDomain = (text: string): boolean => DOMAIN_RE.test(text);

/** The domain in what a person types or pastes, such as `https://*.Ads.example.com/path`. */
export function toDomain(input: unknown): string | null {
  if (typeof input !== "string") return null;
  if (isDomain(input)) return input;
  const host = URL.parse(`http://${input.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")}`)?.hostname;
  const domain = host?.replace(/^\*\./, "").replace(/\.$/, "") ?? "";
  return isDomain(domain) ? domain : null;
}

/** The first label and the dot after it. In `a\.b.com`, as the DNS library writes it, the first label is `a\.b`. */
const FIRST_LABEL = /^(?:\\.|[^.])*\.?/s;

/** The name itself and then everything above it, the most specific first. */
export function* withParents(name: string): Generator<string> {
  for (let rest = name; rest; rest = rest.replace(FIRST_LABEL, "")) yield rest;
}
