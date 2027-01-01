/** What the user menu needs to know about the login. */
export interface SignIn {
  /** Name of the person, or null if it is unknown. */
  user(): Promise<string | null>;
  signOutUrl: string;
}

/** Cloudflare Access in front of the Worker. */
export const access = (): SignIn => ({
  async user() {
    // Access answers here itself. In `cf dev` it is missing, and the answer is no JSON.
    const response = await fetch("/cdn-cgi/access/get-identity");
    const identity: { name?: string; email?: string } = await response.json().catch(() => ({}));
    return identity.name || identity.email || null;
  },
  signOutUrl: "/cdn-cgi/access/logout",
});
