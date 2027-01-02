/** The login has run out. Loading the page again leads to it. */
export class SignedOutError extends Error {
  override message = "You are signed out. Reload the page.";
}
