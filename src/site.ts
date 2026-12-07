// Site-wide copy and contact details. The promise wording is fixed by CLAUDE.md hard rule 11.
export const PROMISE = "You pay what pros charge. No MastiPop fees for you.";
// Pilot contact address (founder decision, Nov 10). Shown on the site and used as reply-to on
// every email; emails are still sent from hello@mastipop.com, the domain Resend has verified.
export const CONTACT_EMAIL = "mastipopadmin@gmail.com";
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://mastipop.com";

/**
 * Parents' planning (/plan and everything after it) on the live site. Hidden on mastipop.com until
 * real pros' prices are loaded (sample pros never show there), so a parent never gets an empty
 * package. Previews, test builds and this computer always have it. Turn it on in Vercel with
 * HOST_PLANNING=open, then redeploy.
 */
export function hostPlanningOpen(env: Record<string, string | undefined> = process.env): boolean {
  return env.VERCEL_ENV !== "production" || env.HOST_PLANNING === "open";
}

/**
 * The parents' main button on the home page. While planning is off on the live site it goes to the
 * waitlist; once HOST_PLANNING=open (and a redeploy), the same button opens the planning chat.
 */
export function hostCta(env: Record<string, string | undefined> = process.env): { href: "/plan" | "/waitlist"; label: string } {
  return hostPlanningOpen(env) ? { href: "/plan", label: "Plan my party" } : { href: "/waitlist", label: "Join the waitlist" };
}
