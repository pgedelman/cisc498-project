/**
 * The first-open welcome: when it is shown. The screen itself offers an
 * account or carrying on without one; either answer is remembered on the
 * phone, so it is shown once. Pure, so the rule is tested.
 */

/** Where the answer is kept (AsyncStorage; `localStorage` on the web). "1" once the welcome has been answered. */
export const WELCOME_SEEN_KEY = "insiderpulse.welcome-seen";

/** A web address can force the answer, for demos and the screenshot rig: `?welcome=show` or `?welcome=skip`. */
export type WelcomeOverride = "show" | "skip" | null;

/** Reads `?welcome=show|skip` from an address's query string. */
export function welcomeOverride(search: string | null | undefined): WelcomeOverride {
  if (!search) return null;
  const value = /[?&]welcome=([^&#]*)/.exec(search)?.[1]?.toLowerCase();
  return value === "show" || value === "skip" ? value : null;
}

/**
 * Whether the app opens on the welcome.
 *
 * - Someone signed in never sees it.
 * - Someone who has already answered it never sees it again.
 * - `seen: null` means storage could not be read: nobody is stopped at the door for that.
 * - An override in the address wins over both the stored answer and the session.
 */
export function shouldShowWelcome(input: { seen: boolean | null; signedIn: boolean; override?: WelcomeOverride }): boolean {
  if (input.override === "show") return true;
  if (input.override === "skip") return false;
  if (input.signedIn) return false;
  return input.seen === false;
}
