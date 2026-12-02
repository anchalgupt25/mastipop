"use client";
// Book and pay (flow 03, host prototype "pay"): the venue if it's still tentative, 20% today, the
// payment plan, Zelle details with the memo, and what happens if plans change. Booking is a tap.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { confirmBook, loadBook, saveBookedVenue, type BookView, type PackageView } from "@/app/plan/package/actions";
import { PartyFlags, useReportFlags } from "./PartyFlags";

const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

export function BookScreen() {
  const [view, setView] = useState<BookView | PackageView | null>(null);
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  useReportFlags(view?.flags);
  useEffect(() => {
    start(async () => setView(await loadBook()));
  }, []);
  useEffect(() => {
    if (view && view.kind === "book" && view.stage === "booked") router.replace("/plan/party");
    if (view && view.kind !== "book" && view.kind !== "not_ready") router.replace("/plan/package");
  }, [view, router]);

  if (!view) return <p className="plan-loading" role="status">Loading…</p>;
  if (view.kind !== "book") {
    return (
      <div className="pkg-empty stack">
        <p>Let&apos;s get your plan ready first.</p>
        <Link className="primary as-button" href="/plan">
          Plan with Mia
        </Link>
      </div>
    );
  }
  if (view.stage !== "ready") {
    return (
      <div className="pkg-empty stack">
        <p>{view.stage === "expired" ? "The hold on your date has ended. Ask Mia and she'll check your pros again." : "Your pros are still confirming. I'll let you know when it's time to book."}</p>
        <Link className="primary as-button" href="/plan/package">
          Back to my package
        </Link>
      </div>
    );
  }

  const shownError = error ?? view.error ?? null;
  return (
    <div className="stack pkg">
      <PartyFlags flags={view.flags} />
      <h1 className="pkg-title">Book and pay</h1>

      {view.needVenue && (
        <form
          className="pkg-waiting stack"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => setView(await saveBookedVenue(address)));
          }}
        >
          <h2 className="pkg-section-title">First, your venue</h2>
          <p>
            {view.venueName ? `You're leaning towards ${view.venueName}. ` : ""}Book it, then add the address so your pros know where to go.
          </p>
          <label htmlFor="pay-addr">Venue address</label>
          <input id="pay-addr" className="pkg-input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, city" autoComplete="street-address" />
          <button type="submit" className="primary" disabled={pending || address.trim().length < 5}>
            It&apos;s booked, save the address
          </button>
        </form>
      )}

      <section className="pkg-total" aria-labelledby="today-title">
        <h2 id="today-title" className="pkg-section-title">
          Pay today to book
        </h2>
        <p className="pkg-big">{money(view.depositCents)}</p>
        <p className="fine">
          {view.plan[0].pct} of {money(view.collectedCents)}
        </p>
      </section>

      <section className="pkg-total" aria-labelledby="plan-title">
        <h2 id="plan-title" className="pkg-section-title">
          Your payment plan
        </h2>
        <dl>
          {view.plan.map((p) => (
            <div key={p.label} className="pkg-row">
              <dt>
                {p.whenText} <span className="fine">({p.pct})</span>
              </dt>
              <dd>{money(p.amountCents)}</dd>
            </div>
          ))}
        </dl>
        {view.paidDirectCents > 0 && (
          <p className="fine">Your cake ({money(view.paidDirectCents)}) is paid directly to your baker after you book. It&apos;s not part of these payments.</p>
        )}
      </section>

      <section className="pkg-total" aria-labelledby="zelle-title">
        <h2 id="zelle-title" className="pkg-section-title">
          Pay with Zelle
        </h2>
        {view.zelleTo ? (
          <p>
            Send {money(view.depositCents)} to <strong>{view.zelleTo}</strong>
          </p>
        ) : (
          <p>Mia will email you MastiPop&apos;s Zelle details right after you book.</p>
        )}
        <p>
          Memo <strong>{view.memo}</strong>
        </p>
        <p className="fine">I&apos;ll confirm once your payment shows up.</p>
      </section>

      <section className="pkg-left" aria-labelledby="cancel-title">
        <h2 id="cancel-title">If plans change</h2>
        <ul>
          {view.cancelRules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </section>

      {shownError && (
        <p className="plan-error" role="alert">
          {shownError}
        </p>
      )}
      <div className="pkg-cta stack">
        <button
          type="button"
          className="primary pkg-cta-btn"
          disabled={pending || view.needVenue}
          onClick={() =>
            start(async () => {
              const r = await confirmBook();
              if (r.ok) router.replace("/plan/party");
              else setError(r.error ?? "Something went wrong. Please try again.");
            })
          }
        >
          <span className="pkg-cta-main">{view.zelleTo ? <>I&apos;ve sent {money(view.depositCents)} by Zelle. Book it</> : <>Book my party</>}</span>
          <span className="pkg-cta-sub">Your pros are holding your date until {view.holdUntilText}</span>
        </button>
      </div>
    </div>
  );
}
