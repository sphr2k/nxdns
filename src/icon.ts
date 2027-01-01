import { toDomain } from "./domain";
import { rootDomain } from "./root-domain";

const HEADERS = {
  "cache-control": "private, max-age=604800",
  "content-security-policy": "default-src 'none'; sandbox",
  "x-content-type-options": "nosniff",
};

/** The favicon of a site. DuckDuckGo learns only the root domain, and not who asks. */
export async function icon(input: string | null): Promise<Response> {
  const domain = toDomain(input);
  const response =
    domain &&
    (await fetch(`https://icons.duckduckgo.com/ip3/${rootDomain(domain)}.ico`, { cf: { cacheTtl: 30 * 86_400 } }));
  const type = response ? response.headers.get("content-type") : null;
  if (!response || !response.ok || !type?.startsWith("image/")) {
    return new Response(null, { status: 404, headers: HEADERS });
  }
  return new Response(response.body, { headers: { ...HEADERS, "content-type": type } });
}
