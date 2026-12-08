// Blank pro drafts (decisions 2026-12-07). Until this fix, opening /pro made a pro record on every
// visit, so the founder's board filled with "No name yet" rows from link previews, new browsers and
// crawlers. A blank draft is one nobody ever answered: still STARTED, no name, no phone or email,
// and nothing typed to Mia. The board hides them; the founder can clear the ones older than a day
// (younger ones may still be on the page). Each goes through removePro, so it's deleted the same way.
import { and, eq, isNull, lt, sql, type SQL } from "drizzle-orm";
import type { Database } from "@/db";
import { opsAudit, vendors } from "@/db/schema";
import type { Clock } from "@/time";
import { removePro, type RemoveDeps } from "./remove-pro";

const DAY_MS = 86_400_000;

/** A sign-up row nobody ever answered. Use in a where() on vendors. */
export const isBlankDraft: SQL = and(
  eq(vendors.onboardingState, "STARTED"),
  eq(vendors.sample, false),
  isNull(vendors.sheetId),
  isNull(vendors.removedAt),
  isNull(vendors.phone),
  isNull(vendors.email),
  isNull(vendors.contactEmail),
  isNull(vendors.contactName),
  isNull(vendors.businessName),
  isNull(vendors.displayName),
  sql`not exists (select 1 from messages m where m.thread = 'vendor:' || ${vendors.id}::text and m.direction = 'in')`,
)!;

const olderThanADay = (clock: Clock) => lt(vendors.createdAt, new Date(clock.now().getTime() - DAY_MS));

export async function blankDraftCount(db: Database, clock: Clock): Promise<{ total: number; clearable: number }> {
  const [r] = await db
    .select({
      total: sql<number>`count(*)::int`,
      clearable: sql<number>`count(*) filter (where ${vendors.createdAt} < ${new Date(clock.now().getTime() - DAY_MS).toISOString()}::timestamptz)::int`,
    })
    .from(vendors)
    .where(and(isBlankDraft, eq(vendors.testData, false)));
  return { total: r?.total ?? 0, clearable: r?.clearable ?? 0 };
}

/** Deletes blank drafts older than a day. One audit row with the count; no contact details exist to log. */
export async function clearBlankDrafts(deps: RemoveDeps, input: { actor: string }): Promise<{ removed: number }> {
  const rows = await deps.db.select({ id: vendors.id }).from(vendors).where(and(isBlankDraft, olderThanADay(deps.clock)));
  let removed = 0;
  for (const { id } of rows) {
    // removePro checks the row is still blank once it holds the lock: a pro who answers meanwhile stays.
    const r = await removePro(deps, { vendorId: id, actor: input.actor, onlyIf: isBlankDraft, quiet: true });
    if (r.ok) removed += 1;
  }
  if (removed) await deps.db.insert(opsAudit).values({ actor: input.actor, action: "blank_drafts_cleared", entity: "vendor", detail: { removed } });
  return { removed };
}
