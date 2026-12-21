// Removing a pro from the ops console (decisions 2026-12-07): test sign-ups, a pro who asked to leave,
// or a declined or spam sign-up. Only pros who signed up in the app (not sample pros, not workbook pros).
//
// - No jobs, offers or photo checks: deleted for good. Profile, prices, photos, chat, review notes,
//   pre-vetting reports, sign-ins, codes, funnel events and pending timers all go.
// - Any job history: hidden. Jobs, offers, payouts, prices and the state log stay, so the money adds
//   up. Their contact details (parlor address too), story, photos, chat, review notes, sign-ins and codes go.
//
// Either way they leave the boards and the package builder, can't sign in, and their phone or email
// can sign up again. The ops audit log records who did it, never their contact details.
import { and, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "@/db";
import {
  authDevices,
  emailCodes,
  funnelEvents,
  hosts,
  jobs,
  messages,
  opsAudit,
  opsFlags,
  photoChecks,
  portfolioItems,
  prevettingReports,
  scheduledJobs,
  vendorCodes,
  vendorDocuments,
  vendorLinks,
  vendorPackages,
  vendorRequests,
  vendorReviewNotes,
  vendorServices,
  vendorSources,
  vendors, vendorCalendar, vendorCalendarLinks, vendorProfileEdits } from "@/db/schema";
import type { Clock } from "@/time";
import type { MediaStore } from "@/vendor/media";

export type RemoveDeps = { db: Database; clock: Clock; media: MediaStore };
export type RemovalMode = "delete" | "hide";
export type Preview = { ok: true; name: string; business: string | null; mode: RemovalMode } | { ok: false; reason: string };
export type RemoveResult = { ok: true; mode: RemovalMode; filesLeft: number } | { ok: false; reason: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function find(db: Database | Tx, vendorId: string) {
  if (!UUID.test(vendorId)) return null;
  const [v] = await db
    .select({ id: vendors.id, contactName: vendors.contactName, displayName: vendors.displayName, business: vendors.businessName, phone: vendors.phone, email: vendors.email, contactEmail: vendors.contactEmail, sample: vendors.sample, sheetId: vendors.sheetId, removedAt: vendors.removedAt })
    .from(vendors)
    .where(eq(vendors.id, vendorId));
  return v ?? null;
}

function refusal(v: Awaited<ReturnType<typeof find>>): string | null {
  if (!v) return "That pro isn't here.";
  if (v.sample || v.sheetId) return "Only pros who signed up in the app can be removed here.";
  if (v.removedAt) return "This pro was already removed.";
  return null;
}

/** Any job, offer or photo check means hide, not delete, so money and party records stay whole. */
async function hasHistory(db: Database | Tx, vendorId: string): Promise<boolean> {
  const [r] = await db.execute<{ yes: boolean }>(sql`
    select exists(select 1 from ${jobs} where ${jobs.vendorId} = ${vendorId})
        or exists(select 1 from ${vendorRequests} where ${vendorRequests.vendorId} = ${vendorId})
        or exists(select 1 from ${photoChecks} where ${photoChecks.vendorId} = ${vendorId}) as yes`);
  return !!r?.yes;
}

const nameOf = (v: { contactName: string | null; displayName: string | null; business: string | null }) => v.contactName ?? v.displayName ?? v.business ?? "No name yet";

/** What Remove will do to this pro, for the confirm button. */
export async function removalPreview(db: Database, vendorId: string): Promise<Preview> {
  const v = await find(db, vendorId);
  const no = refusal(v);
  if (no || !v) return { ok: false, reason: no ?? "That pro isn't here." };
  return { ok: true, name: nameOf(v), business: v.business, mode: (await hasHistory(db, v.id)) ? "hide" : "delete" };
}

/** `onlyIf`: an extra condition on the vendors row, checked under the lock (clearing blank drafts uses it).
 *  `quiet`: no audit row per pro, for a batch that writes its own. */
export async function removePro(deps: RemoveDeps, input: { vendorId: string; actor: string; onlyIf?: SQL; quiet?: boolean }): Promise<RemoveResult> {
  const vendorId = String(input.vendorId);
  const outcome = await deps.db.transaction(async (tx) => {
    // Lock the row so two removals (or a removal and a sign-in) can't interleave.
    if (!UUID.test(vendorId)) return { ok: false as const, reason: "That pro isn't here." };
    await tx.execute(sql`select 1 from ${vendors} where ${vendors.id} = ${vendorId} for update`);
    const v = await find(tx, vendorId);
    const no = refusal(v);
    if (no || !v) return { ok: false as const, reason: no ?? "That pro isn't here." };
    if (input.onlyIf) {
      const [still] = await tx.select({ id: vendors.id }).from(vendors).where(and(eq(vendors.id, v.id), input.onlyIf));
      if (!still) return { ok: false as const, reason: "This pro has changed since. Please look again." };
    }
    const mode: RemovalMode = (await hasHistory(tx, v.id)) ? "hide" : "delete";

    const files = [
      ...(await tx.select({ p: portfolioItems.storagePath }).from(portfolioItems).where(eq(portfolioItems.vendorId, v.id))).map((r) => r.p),
      ...(await tx.select({ p: vendorDocuments.storagePath }).from(vendorDocuments).where(eq(vendorDocuments.vendorId, v.id))).map((r) => r.p),
    ];

    // The one place append-only chat and pre-vetting rows may be deleted (migration 20261208000000).
    await tx.execute(sql`set local mastipop.erasing_pro = 'on'`);
    const threads = [`vendor:${v.id}`];
    if (v.phone) threads.push(`sms:${v.phone}`, `whatsapp:${v.phone}`);
    for (const e of new Set([v.email, v.contactEmail].filter((x): x is string => !!x).map((x) => x.toLowerCase()))) {
      // An email a host also uses keeps its messages: they're the host's too.
      const [host] = await tx.select({ id: hosts.id }).from(hosts).where(sql`lower(${hosts.email}) = ${e}`);
      if (!host) threads.push(`email:${e}`);
    }
    await tx.delete(messages).where(inArray(messages.thread, threads));
    await tx.delete(prevettingReports).where(eq(prevettingReports.vendorId, v.id));

    await tx.delete(vendorReviewNotes).where(eq(vendorReviewNotes.vendorId, v.id));
    await tx.delete(vendorProfileEdits).where(eq(vendorProfileEdits.vendorId, v.id));
    await tx.delete(vendorCalendar).where(eq(vendorCalendar.vendorId, v.id));
    await tx.delete(vendorCalendarLinks).where(eq(vendorCalendarLinks.vendorId, v.id));
    await tx.delete(portfolioItems).where(eq(portfolioItems.vendorId, v.id));
    await tx.delete(vendorDocuments).where(eq(vendorDocuments.vendorId, v.id));
    await tx.delete(vendorSources).where(eq(vendorSources.vendorId, v.id));
    const dests = [v.phone, v.email].filter((d): d is string => !!d);
    await tx.delete(vendorCodes).where(or(eq(vendorCodes.vendorId, v.id), dests.length ? inArray(vendorCodes.destination, dests) : undefined));
    if (v.email) await tx.delete(emailCodes).where(sql`lower(${emailCodes.email}) = lower(${v.email})`);
    await tx.delete(authDevices).where(and(eq(authDevices.userKind, "vendor"), eq(authDevices.userId, v.id)));
    await tx.delete(vendorLinks).where(eq(vendorLinks.vendorId, v.id));
    await tx.delete(scheduledJobs).where(and(eq(scheduledJobs.entityId, v.id), inArray(scheduledJobs.state, ["pending", "failed"])));

    if (mode === "delete") {
      await tx.delete(funnelEvents).where(eq(funnelEvents.sessionId, v.id));
      await tx.delete(opsFlags).where(eq(opsFlags.entityId, v.id));
      const services = (await tx.select({ id: vendorServices.id }).from(vendorServices).where(eq(vendorServices.vendorId, v.id))).map((s) => s.id);
      if (services.length) await tx.delete(vendorPackages).where(inArray(vendorPackages.serviceId, services));
      await tx.delete(vendorServices).where(eq(vendorServices.vendorId, v.id));
      await tx.delete(vendors).where(eq(vendors.id, v.id));
    } else {
      await tx
        .update(vendors)
        .set({
          removedAt: deps.clock.now(),
          removedBy: input.actor,
          phone: null,
          phoneVerifiedAt: null,
          email: null,
          emailVerifiedAt: null,
          contactEmail: null,
          zelle: null,
          legalName: null,
          contactName: null,
          story: null,
          homeZip: null,
          studioAddress: null,
          notes: null,
        })
        .where(and(eq(vendors.id, v.id), isNull(vendors.removedAt)));
    }

    if (!input.quiet) await tx.insert(opsAudit).values({
      actor: input.actor,
      action: mode === "delete" ? "pro_deleted" : "pro_hidden",
      entity: "vendor",
      entityId: v.id,
      detail: { business: v.business, files: files.length },
    });
    return { ok: true as const, mode, files };
  });
  if (!outcome.ok) return outcome;

  // Files go after the rows are gone, so a storage hiccup never leaves a half-removed profile. If it
  // fails, the founder is told and an ops flag lists how many are left (never the paths' owner details).
  try {
    await deps.media.remove(outcome.files);
    return { ok: true, mode: outcome.mode, filesLeft: 0 };
  } catch {
    await deps.db.insert(opsFlags).values({ kind: "pro_files_left", entity: "vendor", entityId: vendorId, note: `${outcome.files.length} photo or permit files of a removed pro are still in storage (folder ${vendorId}/).` });
    return { ok: true, mode: outcome.mode, filesLeft: outcome.files.length };
  }
}
