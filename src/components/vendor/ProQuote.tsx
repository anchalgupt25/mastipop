"use client";
// A job ask on a family's pictures (flow 10, fixed-price ask, decisions 2026-12-20). The price comes from
// the pro's own list. The pro taps: are you available, can you recreate it (and what would change), then
// "Yes, it all works". Code checks every step; the pro never sees the family's budget, name or contact.
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { confirmMyQuote, loadQuote, passOnQuote, sendQuote } from "@/app/pro/quote/actions";
import type { ProQuoteView } from "@/server/quotes";

type Answer = "as_is" | "with_changes" | "not_this";
interface Draft {
  answer?: Answer;
  changes: string;
}

const ANSWERS: [Answer, string][] = [
  ["as_is", "Yes, as it is"],
  ["with_changes", "Similar, with some changes"],
  ["not_this", "No"],
];
const money = (c: number) => `$${(c / 100).toLocaleString("en-US")}`;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const label = <T extends string>(pairs: [T, string][], v: T | null | undefined) => pairs.find(([k]) => k === v)?.[1] ?? "";

export function ProQuote() {
  const id = String(useParams<{ id: string }>().id ?? "");
  const [view, setView] = useState<ProQuoteView | "signin" | null | undefined>(undefined);
  const [available, setAvailable] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const reload = () => start(async () => setView(await loadQuote(id)));
  useEffect(reload, [id]);

  if (view === undefined) return <p className="plan-loading">Opening the job…</p>;
  if (view === "signin")
    return (
      <div className="stack">
        <h1 className="quote-title">Please sign in</h1>
        <p>Sign in with the phone number or email you gave MastiPop, and this job opens again.</p>
        <Link className="primary as-button" href={`/pro/signin?next=${encodeURIComponent(`/pro/quote/${id}`)}`}>
          Sign in
        </Link>
      </div>
    );
  if (view === null) return <p>We couldn&apos;t find that job. It may have been sent to someone else&apos;s account.</p>;

  const v = view;
  const what = v.area === "decor" ? "decor" : "cake";
  const top = v.offer[0];
  const when = [v.party.date, v.party.timeOfDay].filter(Boolean).join(", ");
  const d = (pid: string): Draft => drafts[pid] ?? { changes: "" };
  const set = (pid: string, patch: Partial<Draft>) => setDrafts({ ...drafts, [pid]: { ...d(pid), ...patch } });
  const act = (fn: () => Promise<{ ok: boolean; reason?: string }>) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : (r.reason ?? "That didn't work. Please try again."));
      setView(await loadQuote(id));
    });

  const header = (
    <>
      {v.testRun && (
        <aside className="test-run-banner" aria-label="Test run">
          Test run. This job is part of our testing as we get ready to launch in January.
        </aside>
      )}
      <h1 className="quote-title">
        New {what} job{top ? ` for ${money(top.cents)}` : ""}
        {when ? ` on ${when}` : ""}
      </h1>
      {v.offer.length > 1 && (
        <p className="quote-offer">
          {v.offer.map((o, i) => (i === 0 ? `${money(o.cents)} for ${lower(o.label)}` : `, or ${money(o.cents)} if the family keeps it to ${lower(o.label)}`)).join("")}.
        </p>
      )}
      <ul className="quote-facts" aria-label="The party">
        <li>{v.party.occasion}</li>
        {v.party.city && <li>{v.party.city} (exact address after booking)</li>}
        {v.party.kids !== null && (
          <li>
            {v.party.kids} kids{v.party.ages.length ? `, ages ${v.party.ages.join(", ")}` : ""}
          </li>
        )}
        {v.party.theme && <li>Theme: {v.party.theme}</li>}
        {v.cakeWords && <li>Cake: {v.cakeWords}</li>}
      </ul>
      <p className="fine">This is your own price from your list. You receive it minus MastiPop&apos;s commission, as with every job.</p>
    </>
  );

  const answeredPics = (
    <ol className="quote-pics" aria-label="Your answers">
      {v.photos.map((p, i) => {
        const a = v.answered.find((x) => x.photoId === p.id);
        return (
          <li key={p.id} className="quote-pic stack">
            {/* eslint-disable-next-line @next/next/no-img-element -- private picture served by our own route */}
            <img src={`/pro/quote/${v.id}/photo/${p.id}`} alt={`The family's ${what} picture ${i + 1}`} />
            {a && (
              <p>
                <strong>{label(ANSWERS, a.answer)}</strong>
                {a.changes ? `: ${a.changes}` : ""}
              </p>
            )}
            {a?.answer === "with_changes" && a.changeSize === "small" && a.familyWords && <p className="quote-family-words">We&apos;d tell the family: &ldquo;{a.familyWords}&rdquo;</p>}
          </li>
        );
      })}
    </ol>
  );

  const errorLine = error && (
    <p className="plan-error" role="alert">
      {error}
    </p>
  );

  // Answered: waiting for "Yes, it all works" (a tap, never a typed yes).
  if (v.state === "ANSWERED") {
    return (
      <div className="stack">
        {header}
        {answeredPics}
        <h2 className="quote-ask">Do the design, date, time and price work for you?</h2>
        <p>We&apos;ll confirm the booking within {v.holdHours} hours.</p>
        {errorLine}
        <button type="button" className="primary" disabled={pending} onClick={() => act(() => confirmMyQuote({ requestId: v.id, version: v.version, works: true }))}>
          Yes, it all works
        </button>
        <button type="button" className="chip" disabled={pending} onClick={() => act(() => confirmMyQuote({ requestId: v.id, version: v.version, works: false }))}>
          No, it doesn&apos;t work
        </button>
      </div>
    );
  }

  if (v.state !== "SENT") {
    const large = v.state === "DECLINED" && v.answered.some((a) => a.answer === "with_changes" && a.changeSize !== "small");
    const message =
      v.state === "CONFIRMED"
        ? `Thank you. We'll confirm the booking within ${v.holdHours} hours.`
        : v.state === "RELEASED"
          ? "This one didn't go ahead, so you're free that day. Thank you for saying yes. We'll ask you about the next one."
          : large
            ? "Thank you. Those changes are bigger than this family is after, so we won't put this one forward this time. We'll ask you about the next one."
            : v.state === "DECLINED"
              ? "Thanks for letting us know. We'll ask you about the next one."
              : v.state === "EXPIRED"
                ? "This job has closed. We'll ask you about the next one."
                : "This job has closed.";
    return (
      <div className="stack">
        {header}
        <p role="status" className="done-card">
          {message}
        </p>
        {v.answered.length > 0 && answeredPics}
        <Link className="linkish" href="/pro">
          Back to my profile
        </Link>
      </div>
    );
  }

  // Step 1: are you available?
  if (!available) {
    return (
      <div className="stack">
        {header}
        <ol className="quote-pics" aria-label="The family's pictures">
          {v.photos.map((p, i) => (
            <li key={p.id} className="quote-pic stack">
              {/* eslint-disable-next-line @next/next/no-img-element -- private picture served by our own route */}
              <img src={`/pro/quote/${v.id}/photo/${p.id}`} alt={`The family's ${what} picture ${i + 1}`} />
              {p.note && <p className="fine">The family says: &ldquo;{p.note}&rdquo;</p>}
            </li>
          ))}
        </ol>
        {v.fidelity && <p className="quote-fidelity">{v.fidelity}</p>}
        {v.note && <p className="quote-fidelity">A note from MastiPop: {v.note}</p>}
        <h2 className="quote-ask">Are you available?</h2>
        <p>
          Please reply by <strong>{v.replyByText}</strong>.
        </p>
        {errorLine}
        <button type="button" className="primary" disabled={pending} onClick={() => setAvailable(true)}>
          Yes, I&apos;m available
        </button>
        <div className="chips">
          <button type="button" className="chip" disabled={pending} onClick={() => act(() => passOnQuote({ requestId: v.id, version: v.version, reason: "busy" }))}>
            I&apos;m not free that day
          </button>
          <button type="button" className="chip" disabled={pending} onClick={() => act(() => passOnQuote({ requestId: v.id, version: v.version, reason: "not_for_me" }))}>
            Not for me
          </button>
        </div>
      </div>
    );
  }

  // Step 2: can you recreate it?
  const ready = v.photos.every((p) => {
    const x = d(p.id);
    return !!x.answer && (x.answer !== "with_changes" || x.changes.trim().length >= 3);
  });
  return (
    <div className="stack">
      {header}
      {v.fidelity && <p className="quote-fidelity">{v.fidelity}</p>}
      {v.note && <p className="quote-fidelity">A note from MastiPop: {v.note}</p>}
      {errorLine}
      <ol className="quote-pics" aria-label="The family's pictures">
        {v.photos.map((p, i) => {
          const x = d(p.id);
          return (
            <li key={p.id} className="quote-pic stack">
              {/* eslint-disable-next-line @next/next/no-img-element -- private picture served by our own route */}
              <img src={`/pro/quote/${v.id}/photo/${p.id}`} alt={`The family's ${what} picture ${i + 1}`} />
              {p.note && <p className="fine">The family says: &ldquo;{p.note}&rdquo;</p>}
              <fieldset>
                <legend>{v.photos.length > 1 ? `Can you recreate picture ${i + 1}?` : "Can you recreate it?"}</legend>
                <div className="chips">
                  {ANSWERS.map(([k, l]) => (
                    <button key={k} type="button" className="chip" aria-pressed={x.answer === k} onClick={() => set(p.id, { answer: k })}>
                      {l}
                    </button>
                  ))}
                </div>
              </fieldset>
              {x.answer === "with_changes" && (
                <>
                  <label htmlFor={`chg-${p.id}`}>What would you change?</label>
                  <textarea id={`chg-${p.id}`} rows={3} maxLength={500} value={x.changes} onChange={(e) => set(p.id, { changes: e.target.value })} />
                  <p className="fine">Small changes are fine. Bigger ones may not suit this family.</p>
                </>
              )}
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        className="primary"
        disabled={pending || !ready}
        onClick={() =>
          act(() =>
            sendQuote({
              requestId: v.id,
              version: v.version,
              items: v.photos.map((p) => {
                const x = d(p.id);
                return { photo_id: p.id, answer: x.answer!, changes: x.answer === "with_changes" ? x.changes.trim() : undefined };
              }),
            }),
          )
        }
      >
        Next
      </button>
      {!ready && <p className="fine">Answer for every picture to go on. With changes, say what you&apos;d change.</p>}
    </div>
  );
}
