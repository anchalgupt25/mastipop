// Saving /workshops sign-ups: one row per email in workshop_signups (kept apart from the party
// waitlist, so the founder can track them on their own in /ops/workshops).
//
// Step 2 is linked to step 1 by a signed token the server hands back after step 1, not by the
// email alone, so nobody can write answers onto someone else's row by typing their email. Answers
// are saved once: a second step 2 for the same row changes nothing.
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Senders } from "@/adapters";
import type { Database } from "@/db";
import { workshopSignups } from "@/db/schema";
import { hmac, sameHash } from "@/auth/crypto";
import { workshopsEmail } from "./email";
import type { WorkshopDetails, WorkshopSignup } from "./schema";

export const detailsToken = (id: string) => `${id}.${hmac(`workshop-details:${id}`)}`;

/** The step-2 token, or "" if it can't be signed (AUTH_SECRET missing): step 1 is saved either way. */
function tokenFor(id: string): string {
  try {
    return detailsToken(id);
  } catch (err) {
    console.error("workshops step-2 token not signed; follow-up answers will be dropped", err);
    return "";
  }
}

export function idFromToken(token: string): string | null {
  const [id, sig] = String(token ?? "").split(".");
  if (!id || !sig || !/^[0-9a-f-]{36}$/.test(id)) return null;
  return sameHash(sig, hmac(`workshop-details:${id}`)) ? id : null;
}

/**
 * Step 1. A new email gets one confirmation email (logged, not sent, outside the live site); a repeat
 * sees the same thank-you and gets no second email. A failed email never loses the sign-up.
 */
export async function saveWorkshopSignup(
  db: Database,
  send: Senders,
  s: WorkshopSignup,
  opts: { onEmailError?: (err: unknown) => void } = {},
): Promise<{ status: "joined" | "already"; token: string }> {
  const email = s.email.toLowerCase();
  const [row] = await db
    .insert(workshopSignups)
    .values({
      email,
      teach: s.teach,
      city: s.city,
      source: s.source,
      utm: s.utm,
    })
    .onConflictDoNothing()
    .returning({ id: workshopSignups.id });
  if (row) {
    const mail = workshopsEmail();
    try {
      await send.email({ to: email, template: mail.template, subject: mail.subject, body: mail.body, html: mail.html });
    } catch (err) {
      (opts.onEmailError ?? ((e) => console.error("workshops confirmation email failed", e)))(err);
    }
    return { status: "joined", token: tokenFor(row.id) };
  }
  const [existing] = await db
    .select({ id: workshopSignups.id })
    .from(workshopSignups)
    .where(sql`lower(${workshopSignups.email}) = ${email}`);
  return { status: "already", token: tokenFor(existing!.id) };
}

export async function saveWorkshopDetails(db: Database, token: string, d: WorkshopDetails): Promise<"saved" | "ignored"> {
  let id: string | null = null;
  try {
    id = idFromToken(token);
  } catch {
    // No signing secret: nothing can be checked, so nothing is written.
  }
  if (!id) return "ignored";
  const updated = await db
    .update(workshopSignups)
    .set({
      stage: d.stage ?? null,
      blocker: d.blocker ?? null,
      venue: d.venue ?? null,
      phone: d.phone ?? null,
      detailsAt: sql`now()`,
    })
    .where(and(eq(workshopSignups.id, id), isNull(workshopSignups.detailsAt)))
    .returning({ id: workshopSignups.id });
  return updated.length ? "saved" : "ignored";
}

export type WorkshopSignupRow = typeof workshopSignups.$inferSelect;

export async function listWorkshopSignups(db: Database): Promise<WorkshopSignupRow[]> {
  return db.select().from(workshopSignups).orderBy(desc(workshopSignups.createdAt));
}

export const WORKSHOP_CSV_HEADERS = [
  "Signed up (Pacific)",
  "Email",
  "Teaches",
  "City",
  "Source",
  "UTM",
  "Teaching today",
  "Hardest right now",
  "Would host at",
  "Mobile",
  "Answered step 2 (Pacific)",
];

/** A cell that a spreadsheet would read as a formula gets a leading apostrophe. Phone numbers (+1…) are left alone. */
const safeCell = (v: string) => (/^[=@\t\r]|^[+-](?!\d)/.test(v) ? `'${v}` : v);

export function workshopCsvRows(rows: WorkshopSignupRow[], when: (d: Date) => string): string[][] {
  return [
    WORKSHOP_CSV_HEADERS,
    ...rows.map((r) =>
      [
        when(r.createdAt),
        r.email,
        r.teach,
        r.city,
        r.source,
        Object.entries(r.utm ?? {})
          .map(([k, v]) => `${k}=${v}`)
          .join(" "),
        r.stage ?? "",
        r.blocker ?? "",
        r.venue ?? "",
        r.phone ?? "",
        r.detailsAt ? when(r.detailsAt) : "",
      ].map(safeCell),
    ),
  ];
}
