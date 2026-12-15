"use client";
// A pro's quote on a family's pictures (flow 10 part 2). Per picture: can you make it, what would change
// and how, how close it will look, and a price per size. Sent by tap; code checks it. The pro never sees
// the family's budget, other quotes, name or contact.
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { loadQuote, passOnQuote, sendQuote } from "@/app/pro/quote/actions";
import type { ProQuoteView } from "@/server/quotes";

type Answer = "as_is" | "with_changes" | "not_this";
type Close = "same" | "close" | "different";
interface Draft {
  answer?: Answer;
  changes: string;
  closeness?: Close;
  prices: Record<string, string>;
}

const ANSWERS: [Answer, string][] = [
  ["as_is", "Yes, as it is"],
  ["with_changes", "Yes, with changes"],
  ["not_this", "Not this one"],
];
const CLOSENESS: [Close, string][] = [
  ["same", "Almost the same (95% or more)"],
  ["close", "Close, a few changes"],
  ["different", "A different look"],
];
const money = (c: number | null) => (c ? `$${(c / 100).toLocaleString("en-US")}` : null);
const label = <T extends string>(pairs: [T, string][], v: T | null | undefined) => pairs.find(([k]) => k === v)?.[1] ?? "";

export function ProQuote() {
  const id = String(useParams<{ id: string }>().id ?? "");
  const [view, setView] = useState<ProQuoteView | "signin" | null | undefined>(undefined);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const reload = () => start(async () => setView(await loadQuote(id)));
  useEffect(reload, [id]);

  if (view === undefined) return <p className="plan-loading">Opening the request…</p>;
  if (view === "signin")
    return (
      <div className="stack">
        <h1 className="quote-title">Please sign in</h1>
        <p>Sign in with the phone number or email you gave MastiPop, and this request opens again.</p>
        <Link className="primary as-button" href={`/pro/signin?next=${encodeURIComponent(`/pro/quote/${id}`)}`}>
          Sign in
        </Link>
      </div>
    );
  if (view === null) return <p>We couldn&apos;t find that request. It may have been sent to someone else&apos;s account.</p>;

  const v = view;
  const what = v.area === "decor" ? "decor" : "cake";
  const d = (pid: string): Draft => drafts[pid] ?? { changes: "", prices: {} };
  const set = (pid: string, patch: Partial<Draft>) => setDrafts({ ...drafts, [pid]: { ...d(pid), ...patch } });
  const act = (fn: () => Promise<{ ok: boolean; reason?: string }>) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : (r.reason ?? "That didn't work. Please try again."));
      setView(await loadQuote(id));
    });

  const header = (
    <>
      <h1 className="quote-title">Quote request: {what}</h1>
      <ul className="quote-facts" aria-label="The party">
        <li>{v.party.occasion}</li>
        {v.party.date && (
          <li>
            {v.party.date}
            {v.party.timeOfDay ? `, ${v.party.timeOfDay}` : ""}
          </li>
        )}
        {v.party.city && <li>{v.party.city} (exact address after booking)</li>}
        {v.party.kids !== null && (
          <li>
            {v.party.kids} kids{v.party.ages.length ? `, ages ${v.party.ages.join(", ")}` : ""}
          </li>
        )}
        {v.party.theme && <li>Theme: {v.party.theme}</li>}
        {v.cakeWords && <li>Cake: {v.cakeWords}</li>}
      </ul>
    </>
  );

  if (v.state !== "SENT") {
    return (
      <div className="stack">
        {header}
        <p role="status" className="done-card">
          {v.state === "ANSWERED"
            ? "Thank you. Your quote is with Mia. She'll let you know if the family picks you."
            : v.state === "DECLINED"
              ? "Thanks for letting us know. We'll ask you about the next one."
              : v.state === "EXPIRED"
                ? "This request has closed. We'll ask you about the next one."
                : "This request has closed."}
        </p>
        {v.answered.length > 0 && (
          <ul className="quote-pics" aria-label="Your answers">
            {v.answered.map((a, i) => (
              <li key={a.photoId} className="quote-pic">
                {/* eslint-disable-next-line @next/next/no-img-element -- private picture served by our own route */}
                <img src={`/pro/quote/${v.id}/photo/${a.photoId}`} alt={`Picture ${i + 1}`} />
                <p>
                  <strong>{label(ANSWERS, a.answer)}</strong>
                  {a.changes ? `: ${a.changes}` : ""}
                </p>
                {a.closeness && <p className="fine">{label(CLOSENESS, a.closeness)}</p>}
                <p className="fine">{[a.backdropCents && `Backdrop only ${money(a.backdropCents)}`, a.fullCents && `With welcome board and arch ${money(a.fullCents)}`, a.cakeCents && money(a.cakeCents)].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ul>
        )}
        <Link className="linkish" href="/pro">
          Back to my profile
        </Link>
      </div>
    );
  }

  const ready = v.photos.every((p) => {
    const x = d(p.id);
    if (!x.answer) return false;
    if (x.answer === "not_this") return true;
    if (x.answer === "with_changes" && x.changes.trim().length < 3) return false;
    return !!x.closeness && v.sizes.some((s) => Number(x.prices[s.key]) > 0);
  });

  return (
    <div className="stack">
      {header}
      <p>
        Please reply by <strong>{v.replyByText}</strong>. Quote your usual price; you receive it minus MastiPop&apos;s commission, as with every job.
      </p>
      {v.fidelity && <p className="quote-fidelity">{v.fidelity}</p>}
      {error && (
        <p className="plan-error" role="alert">
          {error}
        </p>
      )}
      <ol className="quote-pics" aria-label="The family's pictures">
        {v.photos.map((p, i) => {
          const x = d(p.id);
          const can = x.answer && x.answer !== "not_this";
          return (
            <li key={p.id} className="quote-pic stack">
              {/* eslint-disable-next-line @next/next/no-img-element -- private picture served by our own route */}
              <img src={`/pro/quote/${v.id}/photo/${p.id}`} alt={`The family's ${what} picture ${i + 1}`} />
              {p.note && <p className="fine">The family says: &ldquo;{p.note}&rdquo;</p>}
              <fieldset>
                <legend>Can you make picture {i + 1}?</legend>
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
                  <label htmlFor={`chg-${p.id}`}>What would change, and how?</label>
                  <textarea id={`chg-${p.id}`} rows={3} maxLength={500} value={x.changes} onChange={(e) => set(p.id, { changes: e.target.value })} />
                </>
              )}
              {can && (
                <>
                  <fieldset>
                    <legend>How close will it look?</legend>
                    <div className="chips">
                      {CLOSENESS.map(([k, l]) => (
                        <button key={k} type="button" className="chip" aria-pressed={x.closeness === k} onClick={() => set(p.id, { closeness: k })}>
                          {l}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  {v.sizes.map((s) => (
                    <div key={s.key} className="quote-price">
                      <label htmlFor={`${s.key}-${p.id}`}>
                        {s.label} {v.sizes.length > 1 && <span className="opt">leave empty if you don&apos;t do this size</span>}
                      </label>
                      <div className="row">
                        <span aria-hidden="true">$</span>
                        <input id={`${s.key}-${p.id}`} inputMode="numeric" value={x.prices[s.key] ?? ""} onChange={(e) => set(p.id, { prices: { ...x.prices, [s.key]: e.target.value.replace(/\D/g, "").slice(0, 5) } })} />
                      </div>
                    </div>
                  ))}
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
                const cents = (k: string) => (Number(x.prices[k]) > 0 ? Number(x.prices[k]) * 100 : undefined);
                return x.answer === "not_this"
                  ? { photo_id: p.id, answer: "not_this" as const }
                  : { photo_id: p.id, answer: x.answer!, changes: x.answer === "with_changes" ? x.changes.trim() : undefined, closeness: x.closeness, backdrop_cents: cents("backdrop_cents"), full_cents: cents("full_cents"), cake_cents: cents("cake_cents") };
              }),
            }),
          )
        }
      >
        I&apos;m free that day. Send my quote
      </button>
      {!ready && <p className="fine">Answer every picture to send. Anything you can make needs how close it will look and a price.</p>}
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
