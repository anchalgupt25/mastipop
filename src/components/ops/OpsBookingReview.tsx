"use client";
// One booking in /ops (decisions 2026-12-10): Mia's first pick per area, the founder's level and tags
// for each pro, every other priced option with what stands in its way, assign / replace / remove with
// a reason, and Approve to send the package to the parent. Every change is logged for Mia to learn.
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { approvePackageForHost, bookingReview, changeBookingPro, okQuote, putQuoteInPackage } from "@/app/ops/actions";
import { DECISION_REASONS as REASONS, LEVEL_LABEL, splitTag } from "@/ops/pro-tags";
import type { ReviewArea, ReviewView } from "@/server/package-review";
import { OpsJobAsks } from "./OpsJobAsks";

const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;


const STATE_WORDS: Record<string, string> = {
  PACKAGE_REVIEW: "Waiting for your review. The parent can't see it yet.",
  PACKAGE_SHOWN: "With the parent. They haven't held their date yet.",
  HELD: "Parent held their date: approve and ask the pros on Bookings.",
  APPROVED: "Approved",
  SOURCING: "Asking pros",
  NEEDS_ATTENTION: "Needs attention",
  CONFIRMED: "Pros confirmed: waiting for the parent to book",
  BOOKED: "Booked",
  EXPIRED: "Hold ended",
};
const JOB_WORDS: Record<string, string> = { SOURCING: "Asking the pro", HELD: "Pro said yes", BOOKED: "Booked", CANCELLED: "Cancelled" };
const ACTION_WORDS: Record<string, string> = { approve: "Approved for the parent", assign: "Assigned", replace: "Replaced", remove: "Removed" };

export function OpsBookingReview() {
  const id = String(useParams<{ id: string }>().id ?? "");
  const [view, setView] = useState<ReviewView | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const reload = () =>
    start(async () => {
      const v = await bookingReview(id);
      if (v === "signin") router.replace("/ops/signin");
      else setView(v);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reload, [id]);

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : (r.error ?? "That didn't work."));
      const v = await bookingReview(id);
      if (v !== "signin") setView(v);
    });

  if (view === undefined) return <p className="plan-loading" role="status">Loading…</p>;
  if (view === null)
    return (
      <p>
        No package for that booking yet. <Link href="/ops/bookings">Back to bookings</Link>
      </p>
    );

  const b = view.brief;
  const inReview = view.state === "PACKAGE_REVIEW";
  return (
    <div className="stack">
      <Link className="linkish" href="/ops/bookings">
        ← All bookings
      </Link>
      <h1 className="ops-title">
        Booking #{view.ref}
        {view.testRun && <span className="ops-test-tag">Test</span>}
      </h1>
      <p className="fine">
        {b.occasion === "baby_shower" ? "Baby shower" : `Birthday${b.child?.age_turning ? `, turning ${b.child.age_turning}` : ""}`} · {b.date ?? "no date"} · {b.zip ?? ""} · {b.kids ?? "?"} kids
        {b.theme ? ` · ${b.theme}` : ""} · budget {b.budget_cents ? `${money(b.budget_cents)} (${b.budget_firm ? "firm" : "flexible"})` : b.budget_firm === false ? "flexible, no number" : "not set"}
        {view.hostEmail ? ` · ${view.hostEmail}` : ""}
      </p>
      <p role="status">
        <strong>{STATE_WORDS[view.state] ?? view.state}</strong>
        {inReview && view.reviewDueText ? ` Promised to the parent by ${view.reviewDueText}.` : ""}
        {view.approvedText ? ` Approved ${view.approvedText}.` : ""}
      </p>
      {error && (
        <p className="plan-error" role="alert">
          {error}
        </p>
      )}
      <FamilyAsks b={b} />
      <OpsJobAsks bookingId={view.id} onChanged={reload} />
      {view.quotes.length > 0 && (
        <Quotes
          view={view}
          busy={pending}
          onOk={(id) => act(() => okQuote(id))}
          onUse={(requestId, photoId) => act(() => putQuoteInPackage({ bookingId: view.id, requestId, photoId, version: view.snapshotVersion }))}
        />
      )}
      <section className="plan-widget stack" aria-labelledby="pros-title">
        <div className="ops-bar">
          <h2 id="pros-title" className="ops-title">
            Pros
          </h2>
          <span className="fine">
            Total {money(view.totalCents)}
            {view.budgetCents ? ` of ${money(view.budgetCents)}` : ""}
          </span>
        </div>
        {view.afterHold && <p className="fine">The parent has held their date: you can swap a pro for one at the same price or less.</p>}
        {view.areas.map((a) => (
          <AreaBlock key={a.area} a={a} view={view} busy={pending} onChange={(pkgId, reasons, why) => act(() => changeBookingPro({ bookingId: view.id, area: a.area, pkgId, version: view.snapshotVersion, reasons, note: why }))} />
        ))}
      </section>
      {inReview && (
        <section className="plan-widget stack" aria-labelledby="approve-title">
          <h2 id="approve-title" className="ops-title">
            Send to the parent
          </h2>
          <p className="fine">The parent gets an email with a link to their package. Areas with no pro show &quot;We&apos;re finding you one&quot;.</p>
          <label className="fine" htmlFor="approve-note">
            Note for Mia (optional): why this package works
          </label>
          <textarea id="approve-note" className="ops-inline" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          <button type="button" className="primary" disabled={pending} onClick={() => act(() => approvePackageForHost(view.id, view.snapshotVersion, note))}>
            Approve and send to the parent
          </button>
        </section>
      )}
      {view.decisions.length > 0 && (
        <section className="plan-widget stack" aria-labelledby="hist-title">
          <h2 id="hist-title" className="ops-title">
            Your decisions
          </h2>
          <ul className="rv-history">
            {view.decisions.map((d, i) => (
              <li key={i} className="fine">
                {d.at}: {ACTION_WORDS[d.action] ?? d.action}
                {d.area ? ` ${d.area}` : ""}
                {d.from ? ` from ${d.from}` : ""}
                {d.to ? ` to ${d.to}` : ""}
                {d.reasons.length ? ` (${d.reasons.join(", ")})` : ""}
                {d.note ? `: "${d.note}"` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Badges({ level, tags }: { level: string | null; tags: string[] }) {
  return (
    <span>
      <span className="rv-badge">{level ? LEVEL_LABEL[level] : "No level"}</span>
      {tags
        .filter((t) => splitTag(t).type !== "price")
        .slice(0, 6)
        .map((t) => (
          <span key={t} className={`rv-badge${splitTag(t).type === "note" ? " warn" : ""}`}>
            {splitTag(t).word}
          </span>
        ))}
    </span>
  );
}

function AreaBlock({ a, view, busy, onChange }: { a: ReviewArea; view: ReviewView; busy: boolean; onChange: (pkgId: string | null, reasons: string[], note: string) => void }) {
  const [open, setOpen] = useState(!a.current);
  const [pick, setPick] = useState<string | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [why, setWhy] = useState("");
  const cur = a.current;
  const changed = cur && a.miaPick && (a.miaPick.vendor !== cur.displayName || a.miaPick.name !== cur.name);
  const others = a.candidates.filter((c) => c.option.pkgId !== cur?.pkgId);
  const listId = `cands-${a.area}`;
  return (
    <div className="rv-area stack" data-area={a.area}>
      <div className="rv-pick">
        <h3 className="ops-option-name">{a.label}</h3>
        <span className="fine">{a.jobState ? (JOB_WORDS[a.jobState] ?? a.jobState) : cur ? (changed ? "Your pick" : "Mia's pick") : "No pro yet"}</span>
      </div>
      {cur ? (
        <div className="stack">
          <p>
            <strong>{cur.displayName}</strong>
            {cur.sample && <span className="fine"> (sample)</span>}, {cur.name}: parent pays {money(cur.hostLineCents)}, pro gets {money(cur.vendorOfferCents)}
            {cur.paidDirect ? " (paid to the baker directly)" : ""}
          </p>
          {!cur.paidDirect && <Margin family={cur.hostLineCents} payout={cur.vendorOfferCents} floorPct={view.marginFloorPct} />}
          <Badges level={cur.level} tags={cur.tags} />
          {cur.why.length > 0 && <p className="fine">Why: {cur.why.join(" · ")}</p>}
          {changed && a.miaPick && (
            <p className="fine">
              Mia picked {a.miaPick.vendor}, {a.miaPick.name}.
            </p>
          )}
        </div>
      ) : (
        <p className="fine">No pro is assigned. The parent sees &quot;We&apos;re finding you one&quot; until you assign one.</p>
      )}
      {view.canChange && (
        <button type="button" className="chip" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
          {open ? "Close" : cur ? "Change pro" : "Assign a pro"}
        </button>
      )}
      {view.canChange && open && (
        <div id={listId} className="stack">
          {others.length === 0 && <p className="fine">No other pro has a price for this yet. Add one in Pros and prices.</p>}
          <ul className="rv-cands">
            {others.map((c) => {
              const o = c.option;
              const delta = cur ? o.hostLineCents - cur.hostLineCents : null;
              const tooMuch = view.afterHold && delta !== null && delta > 0;
              return (
                <li key={o.pkgId} className="rv-cand" aria-current={pick === o.pkgId}>
                  <div className="rv-pick">
                    <span>
                      <strong>{o.displayName}</strong>
                      {o.sample && <span className="fine"> (sample)</span>}, {o.name}
                    </span>
                    <span>
                      {money(o.hostLineCents)}
                      {delta !== null && delta !== 0 ? <span className="fine"> ({delta > 0 ? `${money(delta)} more` : `${money(-delta)} less`})</span> : null}
                    </span>
                  </div>
                  <Badges level={c.level} tags={c.tags} />
                  {c.eligible ? <span className="fine">Fits the party{o.why.length ? `: ${o.why.join(" · ")}` : ""}</span> : <span className="fine">Heads up: {c.blockers.join(" · ")}</span>}
                  <button type="button" className="chip" disabled={busy || tooMuch} aria-pressed={pick === o.pkgId} onClick={() => setPick(pick === o.pkgId ? null : o.pkgId)}>
                    {tooMuch ? "Costs more than the parent agreed" : pick === o.pkgId ? "Selected" : "Choose"}
                  </button>
                </li>
              );
            })}
          </ul>
          {(pick || (cur && !view.afterHold)) && (
            <fieldset className="stack">
              <legend className="fine">Why? This teaches Mia how you pick.</legend>
              <div className="chips">
                {REASONS.map((r) => (
                  <button key={r} type="button" className="chip" aria-pressed={reasons.includes(r)} onClick={() => setReasons(reasons.includes(r) ? reasons.filter((x) => x !== r) : [...reasons, r])}>
                    {r}
                  </button>
                ))}
              </div>
              <label className="sr-only" htmlFor={`why-${a.area}`}>
                Anything else about this choice
              </label>
              <input id={`why-${a.area}`} className="ops-inline" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Anything else (optional)" maxLength={500} />
              <div className="chips">
                {pick && (
                  <button type="button" className="primary" disabled={busy} onClick={() => onChange(pick, reasons, why)}>
                    Use this pro
                  </button>
                )}
                {cur && !view.afterHold && !pick && (
                  <button type="button" className="chip" disabled={busy} onClick={() => onChange(null, reasons, why)}>
                    Remove {a.label.toLowerCase()} from the package
                  </button>
                )}
              </div>
            </fieldset>
          )}
        </div>
      )}
    </div>
  );
}

const AREA_WORDS: Record<string, string> = { decor: "Decor", cake: "Cake", activities: "Activities", photography: "Photography", return_gifts: "Return gifts", rentals: "Rentals" };
const FIDELITY_WORDS: Record<string, string> = { exact: "Just like the picture", close: "Close is fine", open: "Open to better ideas" };
const PRIORITY_WORDS: Record<string, string> = { price: "Best price", quality: "Top quality", likeness: "Looking like their pictures", wow: "A wow moment" };

/** Flow 10: what the family asked for, their pictures and what matters most. For the founder only. */
function FamilyAsks({ b }: { b: ReviewView["brief"] }) {
  const prios = Object.entries(b.priorities ?? {}) as [string, { wish: string; rating?: number }][];
  const pics = (["decor", "cake"] as const).map((area) => ({ area, v: b[`inspiration_${area}`] })).filter((x) => x.v && x.v.photos.length);
  const quotes = b.existing_quotes?.has ? b.existing_quotes.quotes : [];
  return (
    <section className="plan-widget stack" aria-labelledby="asks-title">
      <h2 id="asks-title" className="ops-title">
        What the family asked for
      </h2>
      {prios.length > 0 && (
        <ul className="fine">
          {prios.map(([area, p]) => (
            <li key={area}>
              {AREA_WORDS[area] ?? area}: {p.wish === "sorted" ? "already sorted" : p.wish === "dont_want" ? "don't need" : `MastiPop${p.rating ? `, ${p.rating} of 5` : ""}${p.wish === "must_have" ? " (must have)" : ""}`}
            </li>
          ))}
        </ul>
      )}
      {b.top_priority && (
        <p className="fine">
          Matters most: <strong>{PRIORITY_WORDS[b.top_priority.first]}</strong>
          {b.top_priority.second ? `, then ${PRIORITY_WORDS[b.top_priority.second].toLowerCase()}` : ""}
        </p>
      )}
      {pics.map(({ area, v }) => (
        <div key={area} className="stack">
          <h3 className="ops-option-name">
            {AREA_WORDS[area]} pictures · {FIDELITY_WORDS[v!.fidelity ?? ""] ?? ""}
          </h3>
          <ul className="insp-grid">
            {v!.photos.map((ph, i) => (
              <li key={ph.id} className="insp-item">
                <a href={`/ops/media/${ph.id}`} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private picture served by our own route */}
                  <img src={`/ops/media/${ph.id}`} alt={`${AREA_WORDS[area]} picture ${i + 1}`} />
                </a>
                {ph.note && <span className="fine">&ldquo;{ph.note}&rdquo;</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {quotes.length > 0 && (
        <p className="fine">
          Quotes they already have (never show pros):{" "}
          {quotes.map((q) => `${AREA_WORDS[q.area]}${q.cents ? ` ${money(q.cents)}` : ""}${q.includes ? ` (${q.includes})` : ""}`).join("; ")}
        </p>
      )}
      {b.text_me?.wanted && <p className="fine">Wants a text when the package is ready.</p>}
    </section>
  );
}

const QUOTE_STATE: Record<string, string> = {
  SENT: "Waiting for their answer",
  ANSWERED: "Answered, not confirmed yet",
  CONFIRMED: "Confirmed: design, date, time and price work",
  RELEASED: "Confirmed, then released after the hold time",
  DECLINED: "Passed",
  EXPIRED: "No answer in time",
  CANCELLED: "Cancelled",
};
const ANSWER_WORDS: Record<string, string> = { as_is: "Can recreate it as it is", with_changes: "Similar, with changes", not_this: "Can't recreate this one" };
const CLOSE_WORDS: Record<string, string> = { same: "almost the same (95%+)", close: "close, a few changes", different: "a different look" };

/** Flow 10: every pro asked to quote on the family's pictures, side by side per area. */
function Quotes({ view, busy, onOk, onUse }: { view: ReviewView; busy: boolean; onOk: (requestId: string) => void; onUse: (requestId: string, photoId: string) => void }) {
  const canUse = ["PACKAGE_REVIEW", "PACKAGE_SHOWN"].includes(view.state);
  const pic = (area: string, id: string) => {
    const list = view.brief[`inspiration_${area as "decor" | "cake"}`]?.photos ?? [];
    return list.findIndex((p) => p.id === id) + 1;
  };
  return (
    <section className="plan-widget stack" aria-labelledby="quotes-title">
      <h2 id="quotes-title" className="ops-title">
        Quotes from pros
      </h2>
      {view.quotes.map((q) => (
        <article key={q.id} className="ops-option stack" aria-label={`${AREA_WORDS[q.area]} quote from ${q.vendorName}`}>
          <h3 className="ops-option-name">
            {AREA_WORDS[q.area]} · {q.vendorName}
            {q.level ? ` · ${LEVEL_LABEL[q.level as keyof typeof LEVEL_LABEL] ?? q.level}` : ""}
          </h3>
          <p className="fine">
            {QUOTE_STATE[q.state] ?? q.state}
            {q.state === "SENT" ? `, reply by ${q.replyByText}` : q.confirmedText ? `, ${q.confirmedText}` : q.answeredText ? `, ${q.answeredText}` : ""}
          </p>
          {q.offer.length > 0 && (
            <p className="fine">
              Asked at:{" "}
              {q.offer
                .map((o) => `${o.key === "backdrop_cents" ? "backdrop and cake stand" : o.key === "full_cents" ? "full set" : "cake"} ${money(o.cents)} (their “${o.setup}”${o.by === "rule" ? ", matched by rule" : ""})`)
                .join(" · ")}
            </p>
          )}
          {q.items.length > 0 && (
            <ul className="fine">
              {q.items.map((i) => (
                <li key={i.photoId}>
                  Picture {pic(q.area, i.photoId)}: {ANSWER_WORDS[i.answer]}
                  {i.changes ? ` (${i.changes})` : ""}
                  {i.changeSize ? `; Mia says ${i.changeSize === "small" ? "small changes" : "large changes, left out"}` : i.closeness ? `; ${CLOSE_WORDS[i.closeness]}` : ""}
                  {i.familyWords ? <span className="block">The family sees: “{i.familyWords}”</span> : null}
                  {[i.backdropCents && ` · backdrop and cake stand ${money(i.backdropCents)}`, i.fullCents && ` · full set ${money(i.fullCents)}`, i.cakeCents && ` · ${money(i.cakeCents)}`].filter(Boolean).join("")}
                  {(() => {
                    const pick = view.quotePicks[q.area];
                    const inPkg = view.inPackage[q.area];
                    const isPick = pick?.requestId === q.id && pick.photoId === i.photoId;
                    const isIn = inPkg?.requestId === q.id && inPkg.photoId === i.photoId;
                    const usable = q.state === "CONFIRMED" && (i.answer === "as_is" || i.changeSize === "small") && (!q.needsFounderOk || !!q.founderOkText);
                    return (
                      <>
                        {isPick && <p className="fine"><strong>Mia&apos;s pick:</strong> {pick.reason.toLowerCase()}.</p>}
                        {isIn ? (
                          <p className="fine"><strong>In the package</strong>{inPkg.size ? `, ${inPkg.size === "full_cents" ? "the full set" : "backdrop and cake stand"} picked by the parent` : ""}.</p>
                        ) : (
                          canUse && usable && (
                            <button type="button" className="chip" disabled={busy} onClick={() => onUse(q.id, i.photoId)}>
                              Use this in the package
                            </button>
                          )
                        )}
                      </>
                    );
                  })()}
                </li>
              ))}
            </ul>
          )}
          {q.needsFounderOk &&
            (q.founderOkText ? (
              <p className="fine">Above their public prices. OK&apos;d {q.founderOkText}.</p>
            ) : (
              <div className="stack">
                <p className="fine">
                  <strong>Above this pro&apos;s public prices.</strong> The family won&apos;t see it until you OK it.
                </p>
                <button type="button" className="chip" disabled={busy} onClick={() => onOk(q.id)}>
                  OK this price
                </button>
              </div>
            ))}
        </article>
      ))}
    </section>
  );
}

/** Principal model (flow 10 part 3): what MastiPop keeps on a line, founder only. */
function Margin({ family, payout, floorPct }: { family: number; payout: number; floorPct: number }) {
  const keep = family - payout;
  const pct = family > 0 ? Math.round((keep / family) * 1000) / 10 : 0;
  return (
    <p className="fine" data-testid="margin">
      MastiPop keeps {money(keep)} ({pct}%){pct < floorPct ? <strong> · below the {floorPct}% floor</strong> : null}
    </p>
  );
}
