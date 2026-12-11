"use client";
// My party, once booked (host prototype "booked"): days to go, payments, Pay your baker for a Class A
// cake, and what happens next. The host sees what each pro does, never who they are, except the
// baker they pay directly (hard rule 5).
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { iPaidMyBaker, loadParty, type PackageView, type PartyView } from "@/app/plan/package/actions";
import { PartyFlags, useReportFlags } from "./PartyFlags";

const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

export function PartyScreen() {
  const [view, setView] = useState<PartyView | PackageView | null>(null);
  const [pending, start] = useTransition();
  useReportFlags(view?.flags);
  useEffect(() => {
    start(async () => setView(await loadParty()));
  }, []);

  if (!view) return <p className="plan-loading" role="status">Loading…</p>;
  if (view.kind !== "party") {
    return (
      <div className="pkg-empty stack">
        <p>Your party isn&apos;t booked yet.</p>
        <Link className="primary as-button" href="/plan/package">
          See my package
        </Link>
      </div>
    );
  }
  const pre = view.payments.find((p) => p.kind === "pre_party");
  const dep = view.payments.find((p) => p.kind === "deposit");
  return (
    <div className="stack pkg">
      <PartyFlags flags={view.flags} />
      <div>
        <h1 className="pkg-title">It&apos;s happening</h1>
        <p className="pkg-status">
          {view.title} · {view.partyDateText}
        </p>
      </div>
      <div className="party-tiles">
        <div className="party-tile">
          <span className="party-tile-big">{view.daysToGo}</span>
          <span>days to go</span>
        </div>
        {dep && (
          <div className="party-tile">
            <span className="party-tile-big">{money(dep.amountCents)}</span>
            <span>{dep.status === "received" ? "received" : "sent today"}</span>
          </div>
        )}
        {pre && (
          <div className="party-tile">
            <span className="party-tile-big">{money(pre.amountCents)}</span>
            <span>due {pre.whenText}</span>
          </div>
        )}
      </div>

      <section className="pkg-waiting" aria-labelledby="invite-title">
        <h2 id="invite-title" className="pkg-section-title">
          Invites and RSVPs
        </h2>
        {view.invite.approved ? (
          <p>
            {view.invite.yesKids} {view.invite.yesKids === 1 ? "kid" : "kids"} and {view.invite.yesAdults} {view.invite.yesAdults === 1 ? "adult" : "adults"} coming so far
            {view.invite.replies ? ` (${view.invite.replies} ${view.invite.replies === 1 ? "reply" : "replies"})` : ""}.
          </p>
        ) : (
          <p>Your invite is drafted from your plan. Check the words, then share the link on WhatsApp or by text.</p>
        )}
        <Link className="primary as-button" href="/plan/invite">
          {view.invite.approved ? "See RSVPs and share" : "Make my invite"}
        </Link>
      </section>

      {view.studio.length > 0 && (
        <section className="pkg-waiting" aria-labelledby="studio-title">
          <h2 id="studio-title" className="pkg-section-title">
            Makeup and hair
          </h2>
          <p>Done at your pro&apos;s place before the party. Mia will confirm your time with them.</p>
          {view.studio.map((s) => (
            <div key={`${s.label}-${s.name}`} className="stack">
              <div className="pkg-row">
                <span>{s.label}</span>
                <strong>{s.name}</strong>
              </div>
              <p>{s.address ? <>Address: <strong>{s.address}</strong></> : `In ${s.city ?? "their city"}. Mia will send the address.`}</p>
            </div>
          ))}
        </section>
      )}

      {view.baker && (
        <section className="pkg-waiting" aria-labelledby="baker-title">
          <h2 id="baker-title" className="pkg-section-title">
            Pay your baker
          </h2>
          <p>Your cake is from a home baker, vetted by MastiPop, and is paid to them directly.</p>
          <div className="pkg-row">
            <span>{view.baker.name}</span>
            <strong>{money(view.baker.amountCents)}</strong>
          </div>
          <p>{view.baker.zelle ? <>Zelle <strong>{view.baker.zelle}</strong></> : "Mia will send your baker's Zelle details."}</p>
          {view.baker.bakerReceived ? (
            <p className="ops-ok">Your baker got it. Thank you.</p>
          ) : (
            <button type="button" className="chip" aria-pressed={view.baker.hostPaid} disabled={pending || view.baker.hostPaid} onClick={() => start(async () => setView(await iPaidMyBaker()))}>
              {view.baker.hostPaid ? "Paid. Waiting for your baker to confirm" : "I've paid my baker"}
            </button>
          )}
        </section>
      )}

      <section className="pkg-total" aria-labelledby="pros-title">
        <h2 id="pros-title" className="pkg-section-title">
          Your pros
        </h2>
        <p>{view.pros.join(" · ")}, all vetted by MastiPop.</p>
      </section>

      <section aria-labelledby="next-title">
        <h2 id="next-title" className="pkg-section-title">
          What happens next
        </h2>
        <ol className="party-steps">
          {view.steps.map((s) => (
            <li key={s.when + s.what} className={s.k}>
              <span className="party-dot" aria-hidden="true" />
              <div>
                <span className="party-when">{s.when}</span>
                <span>{s.what}</span>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
