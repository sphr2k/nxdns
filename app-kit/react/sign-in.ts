/** What the user menu needs to know about the login. */
export interface SignIn {
  /** Name of the person, or null if it is unknown. */
  user(): Promise<string | null>;
  signOutUrl: string;
}
