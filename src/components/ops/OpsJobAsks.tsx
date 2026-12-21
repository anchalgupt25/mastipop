"use client";
// Job asks wait for the founder (decisions 2026-12-21): the pros Mia plans to ask, the price per size
// from each pro's own list, the ask they'll get. Change a price (with a reason), remove or add a pro,
// add a note for the pros, then Send. With no answer, Mia sends them as planned at the time shown.
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { addJobAsk, changeJobAskPrice, jobAsks, removeJobAsk, sendJobAsks, setJobAskNote, type OpsAskPlan, type OpsPlannedAsk } from "@/app/ops/actions";
import { LEVEL_LABEL, splitTag } from "@/ops/pro-tags";

const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const AREA: Record<string, string> = { decor: "Decor", cake: "Cake" };
const SIZE: Record<string, string> = { full_cents: "Full set", backdrop_cents: "Backdrop and cake stand", cake_cents: "Cake" };
const STATE: Record<string, string> = { DRAFT: "Planned", SENT: "Asked", ANSWERED: "Answered", CONFIRMED: "Confirmed", DECLINED: "Said no", EXPIRED: "No answer", CANCELLED: "Removed", RELEASED: "Released" };

export function OpsJobAsks({ bookingId, onChanged }: { bookingId: string; onChanged?: () => void }) {
  const [plan, setPlan] = useState<OpsAskPlan | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const load = async () => {
    const p = await jobAsks(bookingId);
    setPlan(p === "signin" ? null : p);
  };
  useEffect(() => {
    start(load);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId]);

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : (r.error ?? "That didn't work."));
      if (r.ok) after?.();
      await load();
      if (r.ok) onChanged?.();
    });

  if (!plan) return null;
  const planned = plan.areas.reduce((n, a) => n + a.asks.filter((x) => x.state === "DRAFT").length, 0);

  return (
    <section className={`plan-widget stack${plan.waiting ? " ops-asks-waiting" : ""}`} aria-labelledby="asks-title">
      <h2 id="asks-title" className="ops-title">
        {plan.waiting ? "Job asks waiting for you" : "Job asks"}
      </h2>
      {plan.waiting ? (
        <p role="status">
          Nothing has gone to pros yet. Check the pros and prices, then send. <strong>If you don&apos;t, Mia sends them as planned at {plan.autoSendText}.</strong>
        </p>
      ) : (
        <p className="fine">
          {plan.sentText ? `Sent ${plan.sentText}${plan.sentBy === "auto" ? " by Mia, after the wait" : plan.sentBy ? ` by ${plan.sentBy.replace(/^founder:/, "")}` : ""}.` : "Sent as they were planned."} Answers come in below.
        </p>
      )}
      {error && (
        <p className="plan-error" role="alert">
          {error}
        </p>
      )}
      {plan.areas.map((a) => (
        <div key={a.area} className="stack">
          <h3 className="ops-subtitle">
            {AREA[a.area] ?? a.area}
            {a.agreedCents ? <span className="fine"> · family agreed to {money(a.agreedCents)}</span> : null}
          </h3>
          {a.asks.length === 0 && <p className="fine">No pro on the list. {plan.waiting ? "Add one below." : ""}</p>}
          {a.asks.map((x) => (
            <Ask key={x.id} x={x} waiting={plan.waiting} agreedCents={a.agreedCents} busy={pending} act={act} />
          ))}
          {a.removed.length > 0 && <p className="fine">Removed: {a.removed.map((x) => x.vendorName).join(", ")}</p>}
          {plan.waiting && <AddPro area={a.area} addable={a.addable} busy={pending} onAdd={(vendorId) => act(() => addJobAsk({ bookingId, area: a.area, vendorId }))} />}
          {plan.waiting ? (
            <Note key={`${a.area}-${a.note ?? ""}`} area={a.area} initial={a.note ?? ""} busy={pending} onSave={(note) => act(() => setJobAskNote({ bookingId, area: a.area, note }))} />
          ) : (
            a.note && <p className="fine">Your note to the pros: &ldquo;{a.note}&rdquo;</p>
          )}
        </div>
      ))}
      {plan.waiting && (
        <button type="button" className="primary" disabled={pending || planned === 0} onClick={() => act(() => sendJobAsks(bookingId))}>
          Send {planned} {planned === 1 ? "ask" : "asks"} now
        </button>
      )}
    </section>
  );
}

type Act = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => void;

function Ask({ x, waiting, agreedCents, busy, act }: { x: OpsPlannedAsk; waiting: boolean; agreedCents: number | null; busy: boolean; act: Act }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [dollars, setDollars] = useState("");
  const [why, setWhy] = useState("");
  const [removing, setRemoving] = useState(false);
  const draft = waiting && x.state === "DRAFT";
  const style = x.tags.filter((t) => t.startsWith("style:") || t.startsWith("best_for:")).map((t) => splitTag(t).word);
  return (
    <article className="ops-ask stack" aria-label={`${x.vendorName}, ${STATE[x.state] ?? x.state}`}>
      <p>
        <Link href={`/ops/chats/pros/${x.vendorId}`}>
          <strong>{x.vendorName}</strong>
        </Link>
        {x.level ? ` · ${LEVEL_LABEL[x.level] ?? x.level}` : ""}
        {x.sample ? " · sample" : ""}
        {style.length ? <span className="fine"> · {style.join(", ")}</span> : null}
        <span className="fine"> · {STATE[x.state] ?? x.state}</span>
      </p>
      <ul className="ops-tag-list">
        {x.offer.map((o) => (
          <li key={o.key}>
            {SIZE[o.key] ?? o.key}: <strong>{money(o.cents)}</strong>{" "}
            <span className="fine">
              their &ldquo;{o.setup}&rdquo;{o.by === "rule" ? ", matched by the code rule" : ""}
              {o.listCents != null && o.listCents !== o.cents ? `; changed from ${money(o.listCents)} (${o.note})` : ""}
            </span>
            {draft && editing !== o.key && (
              <button
                type="button"
                className="linkish ops-inline"
                disabled={busy}
                onClick={() => {
                  setEditing(o.key);
                  setDollars(String(o.cents / 100));
                  setWhy(o.note ?? "");
                }}
              >
                Change price<span className="sr-only"> for {SIZE[o.key]}</span>
              </button>
            )}
            {draft && editing === o.key && (
              <div className="stack ops-edit">
                <label htmlFor={`p-${x.id}-${o.key}`}>New price, in dollars{agreedCents ? ` (up to ${money(agreedCents)})` : ""}</label>
                <input id={`p-${x.id}-${o.key}`} inputMode="decimal" value={dollars} onChange={(e) => setDollars(e.target.value)} />
                <label htmlFor={`w-${x.id}-${o.key}`}>Why (needed if it differs from their list price of {money(o.listCents ?? o.cents)})</label>
                <input id={`w-${x.id}-${o.key}`} value={why} onChange={(e) => setWhy(e.target.value)} maxLength={200} />
                <div className="chips">
                  <button type="button" className="chip" disabled={busy} onClick={() => act(() => changeJobAskPrice({ requestId: x.id, key: o.key, dollars, note: why }), () => setEditing(null))}>
                    Save price
                  </button>
                  <button type="button" className="linkish" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {draft &&
        (removing ? (
          <div className="stack ops-edit">
            <label htmlFor={`r-${x.id}`}>Why remove {x.vendorName}? (optional, for you and Mia)</label>
            <input id={`r-${x.id}`} value={why} onChange={(e) => setWhy(e.target.value)} maxLength={200} />
            <div className="chips">
              <button type="button" className="chip" disabled={busy} onClick={() => act(() => removeJobAsk(x.id, why))}>
                Remove from the asks
              </button>
              <button type="button" className="linkish" onClick={() => setRemoving(false)}>
                Keep
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="linkish ops-inline" disabled={busy} onClick={() => { setRemoving(true); setWhy(""); }}>
            Remove {x.vendorName}
          </button>
        ))}
    </article>
  );
}

function AddPro({ area, addable, busy, onAdd }: { area: string; addable: { vendorId: string; name: string; level: string | null; sample: boolean }[]; busy: boolean; onAdd: (vendorId: string) => void }) {
  const [pick, setPick] = useState("");
  if (!addable.length) return <p className="fine">No other eligible {AREA[area]?.toLowerCase()} pro to add.</p>;
  return (
    <div className="ops-bar">
      <label htmlFor={`add-${area}`} className="sr-only">
        Add a {AREA[area]?.toLowerCase()} pro
      </label>
      <select id={`add-${area}`} value={pick} onChange={(e) => setPick(e.target.value)}>
        <option value="">Add a {AREA[area]?.toLowerCase()} pro…</option>
        {addable.map((p) => (
          <option key={p.vendorId} value={p.vendorId}>
            {p.name}
            {p.level ? ` (${LEVEL_LABEL[p.level] ?? p.level})` : ""}
            {p.sample ? " · sample" : ""}
          </option>
        ))}
      </select>
      <button type="button" className="chip" disabled={busy || !pick} onClick={() => { onAdd(pick); setPick(""); }}>
        Add
      </button>
    </div>
  );
}

function Note({ area, initial, busy, onSave }: { area: string; initial: string; busy: boolean; onSave: (note: string) => void }) {
  const [note, setNote] = useState(initial);
  return (
    <div className="stack">
      <label htmlFor={`note-${area}`}>Note to the {AREA[area]?.toLowerCase()} pros (optional)</label>
      <p className="fine" id={`note-hint-${area}`}>
        They see it on the job in the app and in the email. Never the family&apos;s name, contact or budget.
      </p>
      <textarea id={`note-${area}`} aria-describedby={`note-hint-${area}`} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      <button type="button" className="chip" disabled={busy || note === initial} onClick={() => onSave(note)}>
        Save note
      </button>
    </div>
  );
}
