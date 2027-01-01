/** The registrable part of a domain. Good enough for co.uk and the like, without the whole Public Suffix List. */
export function rootDomain(domain: string): string {
  const size = /\.(co|com|net|org|gov|ac|edu)\.[a-z]{2}$/.test(domain) ? 3 : 2;
  return domain.split(".").slice(-size).join(".");
}
