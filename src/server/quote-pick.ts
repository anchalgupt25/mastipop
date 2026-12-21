// Flow 10 part 3: turning answered quotes into the package. While the founder reviews, code puts its
// pick (by what matters most to the family) on the decor or cake line, logged as Mia's pick; the
// founder can use any other quote instead. Once the founder has changed that line by hand, code leaves it.
import { and, eq, ne } from "drizzle-orm";
import type { Database } from "@/db";
import { bookings, packageDecisions, quoteItems, quoteRequests } from "@/db/schema";
import type { Brief, PhotoArea } from "@/intake/fields";
import { AREA_TO_SERVICE } from "@/package/areas";
import { setLine, type BuildContext, type PricedOption } from "@/package/build";
import { busyVendorIds, latestSnapshot, loadOffers, saveSnapshot } from "@/package/store";
import { nearestOffer, quoteLine, type AnsweredItem } from "@/quotes/line";
import { pickQuote, type QuoteChoice, type TopPriority } from "@/quotes/pick";
import { localDate } from "@/time";
import type { QuoteDeps } from "./quotes";

type Deps = Pick<QuoteDeps, "db" | "clock" | "config" | "includeSample">;

/** Every picture a pro can make for this area, as a priced line; only quotes the family may see. */
async function quoteLines(deps: Deps, bookingId: string, area: PhotoArea) {
  const { db } = deps;
  const [b] = await db.select({ brief: bookings.brief, timeOfDay: bookings.timeOfDay }).from(bookings).where(eq(bookings.id, bookingId));
  const brief = b.brief as Brief;
  const rows = await db
    .select({ r: quoteRequests, i: quoteItems })
    .from(quoteRequests)
    .innerJoin(quoteItems, eq(quoteItems.quoteRequestId, quoteRequests.id))
    .where(and(eq(quoteRequests.bookingId, bookingId), eq(quoteRequests.area, area), eq(quoteRequests.state, "CONFIRMED"), ne(quoteItems.answer, "not_this")));
  const offers = await loadOffers(db, { includeSample: true });
  const ctx: BuildContext = { today: localDate(deps.clock.now(), deps.config), config: deps.config, busyVendorIds: await busyVendorIds(db, { date: brief.date, timeOfDay: b.timeOfDay, bookingId }) };
  const out: { item: AnsweredItem; line: PricedOption; choice: QuoteChoice }[] = [];
  for (const { r, i } of rows) {
    // Above the pro's public prices: hidden until the founder OKs it (hard rule 11).
    if (r.needsFounderOk && !r.founderOkAt) continue;
    // Fixed-price ask: as it is, or small changes Mia put in plain words for the family. Large never.
    if (!i.closeness || i.closeness === "different") continue;
    if (i.answer === "with_changes" && (i.changeSize !== "small" || !i.familyWords)) continue;
    const item: AnsweredItem = {
      requestId: r.id,
      vendorId: r.vendorId,
      area,
      photoId: i.inspirationPhotoId,
      answer: i.answer as AnsweredItem["answer"],
      changes: i.changes,
      familyWords: i.familyWords,
      closeness: i.closeness,
      prices: { backdrop_cents: i.backdropCents ?? undefined, full_cents: i.fullCents ?? undefined, cake_cents: i.cakeCents ?? undefined },
    };
    const top = Math.max(i.backdropCents ?? 0, i.fullCents ?? 0, i.cakeCents ?? 0);
    const offer = nearestOffer(offers, r.vendorId, AREA_TO_SERVICE[area], top);
    if (!offer) continue;
    const line = quoteLine(item, offer, brief, ctx);
    if (!line) continue;
    out.push({
      item,
      line,
      choice: {
        requestId: r.id,
        vendorId: r.vendorId,
        area,
        photoId: i.inspirationPhotoId,
        answer: item.answer,
        changes: i.changes,
        closeness: i.closeness,
        sizes: line.sizes ? line.sizes.map((s) => ({ key: s.key, hostCents: s.hostLineCents, quoteCents: s.quoteCents })) : [{ key: "cake_cents", hostCents: line.hostLineCents, quoteCents: line.quoteCents }],
        levelRank: line.levelRank ?? 0,
        style: line.style ?? 0,
        lastOfferedAt: line.lastOfferedAt ?? null,
      },
    });
  }
  return { brief, out };
}

/** Code's pick for one area, with its reason, or null when no quote qualifies yet. */
export async function quotePick(deps: Deps, bookingId: string, area: PhotoArea) {
  const { brief, out } = await quoteLines(deps, bookingId, area);
  if (!out.length) return null;
  const snap = await latestSnapshot(deps.db, bookingId);
  const others = (snap?.lines ?? []).filter((l) => l.area !== area).reduce((s, l) => s + l.hostLineCents, 0);
  const firm = brief.budget_firm === true && typeof brief.budget_cents === "number";
  const picked = pickQuote(
    out.map((o) => o.choice),
    {
      first: (brief.top_priority?.first ?? "likeness") as TopPriority,
      second: brief.top_priority?.second as TopPriority | undefined,
      fidelity: brief[`inspiration_${area}`]?.fidelity,
      maxCents: firm ? Math.max(0, brief.budget_cents! - others) : null,
    },
  );
  if (!picked) return null;
  const hit = out.find((o) => o.choice === picked.choice)!;
  return { requestId: hit.item.requestId, photoId: hit.item.photoId, reason: picked.reason, line: hit.line };
}

async function putLine(deps: Deps, input: { bookingId: string; area: PhotoArea; line: PricedOption; actor: string; note: string; expectedVersion?: number }) {
  const { db } = deps;
  const snap = await latestSnapshot(db, input.bookingId);
  if (!snap) return { ok: false as const, reason: "There's no package yet." };
  if (input.expectedVersion !== undefined && snap.version !== input.expectedVersion) return { ok: false as const, reason: "The package changed since you opened it. Here's the latest." };
  const before = snap.lines.find((l) => l.area === input.area) ?? null;
  if (before?.quote && before.quote.requestId === input.line.quote?.requestId && before.quote.photoId === input.line.quote?.photoId) return { ok: true as const, changed: false };
  const next = setLine(snap, input.line, deps.config);
  try {
    await db.transaction(async (tx) => {
      await saveSnapshot(tx as unknown as Database, input.bookingId, next, snap.version + 1);
      await tx.insert(packageDecisions).values({
        actor: input.actor,
        bookingId: input.bookingId,
        snapshotVersion: snap.version + 1,
        area: input.area,
        action: before ? "replace" : "assign",
        fromVendorId: before?.vendorId ?? null,
        fromPackageId: before?.pkgId ?? null,
        toVendorId: input.line.vendorId,
        toPackageId: input.line.pkgId,
        reasons: [],
        note: input.note,
        context: { quote: input.line.quote, sizes: input.line.sizes ?? null, host_line_cents: input.line.hostLineCents },
      });
    });
  } catch {
    return { ok: false as const, reason: "The package changed since you opened it. Here's the latest." };
  }
  return { ok: true as const, changed: true };
}

/**
 * After a quote is answered or OK'd: while the founder is still reviewing, put code's pick on the line,
 * unless the founder already changed that line by hand.
 */
export async function applyQuotePick(deps: Deps, bookingId: string, area: PhotoArea): Promise<boolean> {
  const [b] = await deps.db.select({ state: bookings.state }).from(bookings).where(eq(bookings.id, bookingId));
  if (b?.state !== "PACKAGE_REVIEW") return false;
  const byHand = await deps.db.select({ id: packageDecisions.id }).from(packageDecisions).where(and(eq(packageDecisions.bookingId, bookingId), eq(packageDecisions.area, area), ne(packageDecisions.actor, "mia")));
  if (byHand.length) return false;
  const pick = await quotePick(deps, bookingId, area);
  if (!pick) return false;
  const r = await putLine(deps, { bookingId, area, line: pick.line, actor: "mia", note: pick.reason });
  return r.ok && r.changed;
}

/** The founder uses one pro's answer for one picture on the line (any confirmed, OK'd answer). */
export async function chooseQuoteForLine(deps: Deps, input: { bookingId: string; requestId: string; photoId: string; expectedVersion: number; actor: string }): Promise<{ ok: true } | { ok: false; reason: string }> {
  const [b] = await deps.db.select({ state: bookings.state }).from(bookings).where(eq(bookings.id, input.bookingId));
  if (!b || !["PACKAGE_REVIEW", "PACKAGE_SHOWN"].includes(b.state)) return { ok: false, reason: "Quotes can only be used before the parent holds the date." };
  const [r] = await deps.db.select({ area: quoteRequests.area }).from(quoteRequests).where(and(eq(quoteRequests.id, input.requestId), eq(quoteRequests.bookingId, input.bookingId)));
  if (!r) return { ok: false, reason: "No such quote." };
  const { out } = await quoteLines(deps, input.bookingId, r.area);
  const hit = out.find((o) => o.item.requestId === input.requestId && o.item.photoId === input.photoId);
  if (!hit) return { ok: false, reason: "That quote can't go in the package (not answered, not OK'd yet, or the pro can't be booked for this party)." };
  const res = await putLine(deps, { bookingId: input.bookingId, area: r.area, line: { ...hit.line, why: hit.line.why }, actor: input.actor, note: "Founder used this quote", expectedVersion: input.expectedVersion });
  return res.ok ? { ok: true } : res;
}
