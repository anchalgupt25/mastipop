// Save a waitlist entry: one row per email per list. A repeat shows the same thank-you
// and sends no second email.
import type { Senders } from "@/adapters";
import type { Database } from "@/db";
import { waitlist } from "@/db/schema";
import { waitlistEmail } from "./emails";
import type { WaitlistEntry } from "./schema";

export async function saveWaitlistEntry(
  db: Database,
  send: Senders,
  entry: WaitlistEntry,
  opts: { onEmailError?: (err: unknown) => void } = {},
): Promise<"joined" | "already"> {
  const base = {
    kind: entry.kind,
    name: entry.name,
    email: entry.email.toLowerCase(),
    source: entry.source,
    utm: entry.utm,
  };
  const values =
    entry.kind === "host"
      ? { ...base, city: entry.city, cityOther: entry.cityOther, partyMonth: entry.partyMonth, consentMarketing: entry.consentMarketing }
      : { ...base, phone: entry.phone, businessName: entry.businessName, vendorCategories: entry.categories, link: entry.link };

  const inserted = await db.insert(waitlist).values(values).onConflictDoNothing().returning({ id: waitlist.id });
  if (inserted.length === 0) return "already";

  const mail = waitlistEmail({ kind: entry.kind, name: entry.name });
  try {
    await send.email({ to: base.email, template: mail.template, subject: mail.subject, body: mail.body, html: mail.html });
  } catch (err) {
    // The sign-up is what matters; a failed confirmation email is reported, not shown to the visitor.
    (opts.onEmailError ?? ((e) => console.error("waitlist confirmation email failed", e)))(err);
  }
  return "joined";
}
