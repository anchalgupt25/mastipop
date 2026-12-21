"use client";
// The host's package (flow 03): one line per area with a reason from their own words, other choices
// to swap in, the budget bar and the price line (principal model: no fee line, one all-in price). Every number comes from the
// server's package snapshot.
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { chooseSize, holdMyDate, loadPackage, pickOption, switchAddOn, type HostAddOn, type HostLine, type HostOption, type PackageView } from "@/app/plan/package/actions";
import { PartyFlags, useReportFlags } from "./PartyFlags";

const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const diff = (c: number) => (c === 0 ? "Same price" : c > 0 ? `${money(c)} more` : `${money(-c)} less`);

export function PackageScreen({ promise }: { promise: string }) {
  const [view, setView] = useState<PackageView | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  useReportFlags(view?.flags);
  // Once booked, the party page takes over.
  useEffect(() => {
    if (view?.kind === "ok" && view.stage === "booked") router.replace("/plan/party");
  }, [view, router]);

  useEffect(() => {
    start(async () => setView(await loadPackage()));
  }, []);

  if (!view) {
    return (
      <p className="plan-loading" role="status">
        Putting your package together…
      </p>
    );
  }

  if (view.kind === "not_ready") {
    return (
      <div className="pkg-empty stack">
        <h1 className="pkg-title">Let&apos;s plan your party first</h1>
        <p>Tell Mia about the party, and she&apos;ll put your package together.</p>
        <a className="primary as-button" href="/plan">
          Plan with Mia
        </a>
      </div>
    );
  }

  if (view.kind === "in_review") {
    return (
      <div className="stack">
        <PartyFlags flags={view.flags} />
        <div className="pkg-empty stack" role="status">
          <h1 className="pkg-title">Your package is on its way</h1>
          <p>Mia has picked your pros, and our team is checking each one for your party.</p>
          <p>
            We&apos;ll email it to you{view.email ? <> at {view.email}</> : null}
            {view.byText ? <> by {view.byText}</> : " within 48 hours"}.
          </p>
          <p className="fine">You don&apos;t need to do anything until then.</p>
        </div>
      </div>
    );
  }

  if (view.kind === "nothing_asked") {
    return (
      <div className="stack">
        <PartyFlags flags={view.flags} />
        <div className="pkg-empty stack">
          <h1 className="pkg-title">Nothing to add yet</h1>
          <p>You didn&apos;t pick anything for us to plan. Go back to Mia and tell her what you&apos;d like.</p>
          <a className="primary as-button" href="/plan">
            Back to Mia
          </a>
        </div>
      </div>
    );
  }

  if (view.kind === "over_budget") {
    return (
      <div className="stack">
        <PartyFlags flags={view.flags} />
        <div className="pkg-empty stack" role="status">
          <h1 className="pkg-title">Your must-haves need a little more</h1>
          <p>
            Your budget is {money(view.budgetCents)}, and the must-haves alone start at {money(view.budgetCents + view.gapCents)}, so it&apos;s{" "}
            {money(view.gapCents)} short.
          </p>
          <ul className="pkg-why">
            {view.mustHaves.map((m) => (
              <li key={m.label}>
                {m.label}: from {money(m.minCents)}
              </li>
            ))}
          </ul>
          <p>Ask Mia to stretch the budget a little, or to make one of them a nice-to-have.</p>
          <a className="primary as-button" href="/plan">
            Back to Mia
          </a>
        </div>
      </div>
    );
  }

  const choose = (area: string, pkgId: string) => start(async () => setView(await pickOption(area, pkgId, view.version)));
  const size = (area: string, key: string) => start(async () => setView(await chooseSize(area, key, view.version)));
  const addOn = (area: string, on: boolean) => start(async () => setView(await switchAddOn(area, on, view.version)));
  const stage = view.stage;
  const status =
    stage === "draft"
      ? "Your draft package. Change anything you like, then hold your date."
      : stage === "held"
        ? "Your date is held. I'm checking with each pro now."
        : stage === "ready"
          ? `Your pros are holding ${view.partyDateText ?? "your date"} until ${view.holdUntilText}.`
          : stage === "expired"
            ? "The hold on your date has ended. Ask Mia and she'll check your pros again."
            : "Booked.";
  const done = view.confirmed.filter((c) => c.status === "confirmed").length;

  return (
    <div className="stack pkg">
      <PartyFlags flags={view.flags} />
      <div>
        <h1 className="pkg-title">{view.title}</h1>
        <p className="pkg-status">{status}</p>
      </div>
      {stage === "held" && (
        <section className="pkg-waiting" aria-labelledby="waiting-title">
          <p className="pkg-waiting-kicker">I&apos;ll confirm your pros by</p>
          <p id="waiting-title" className="pkg-waiting-time">
            {view.promiseText}
          </p>
          <p className="fine">
            {done} of {view.confirmed.length} pros confirmed
          </p>
          <ul className="pkg-waiting-list">
            {view.confirmed.map((c) => (
              <li key={c.label}>
                <span>{c.label}</span>
                <span className={`pkg-pill ${c.status}`}>{c.status === "confirmed" ? "Confirmed" : c.status === "asking" ? "Asking" : "Up next"}</span>
              </li>
            ))}
          </ul>
          <p className="fine">Each pro gets your brief and the photos you picked. No pro sees your contact details.</p>
        </section>
      )}
      {view.anySample && (
        <p className="pkg-sample" role="note">
          Demo: these are sample pros with made-up prices, shown so you can try the package.
        </p>
      )}
      {view.error && (
        <p className="plan-error" role="alert">
          {view.error}
        </p>
      )}

      <ul className="pkg-lines" aria-busy={pending}>
        {view.lines.map((l) => (
          <Line
            key={l.area}
            line={l}
            options={stage === "draft" ? (view.options[l.area] ?? []) : []}
            busy={pending}
            draft={stage === "draft"}
            onChoose={(id) => choose(l.area, id)}
            onSize={(key) => size(l.area, key)}
            onRemove={() => addOn(l.area, false)}
          />
        ))}
      </ul>

      {stage === "draft" && view.addOns.filter((a) => !a.on).map((a) => <AddOn key={a.area} addOn={a} busy={pending} onAdd={() => addOn(a.area, true)} />)}

      {view.leftOut.length > 0 && (
        <section className="pkg-left" aria-labelledby="pkg-left-title">
          <h2 id="pkg-left-title">Not in this package</h2>
          <ul>
            {view.leftOut.map((l) => (
              <li key={l.label}>
                <strong>{l.label}.</strong> {l.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="pkg-total" aria-labelledby="pkg-total-title">
        <h2 id="pkg-total-title" className="sr-only">
          Total
        </h2>
        <dl>
          {view.lines.map((l) => (
            <div key={l.area} className="pkg-row">
              <dt>{l.label}</dt>
              <dd>{l.sizes.length > 1 && !l.size ? `from ${money(l.priceCents)}` : money(l.priceCents)}</dd>
            </div>
          ))}
          <div className="pkg-row pkg-sum">
            <dt>Total</dt>
            <dd>{view.needsSize ? `from ${money(view.totalCents)}` : money(view.totalCents)}</dd>
          </div>
          {view.paidDirectCents > 0 && (
            <div className="pkg-row pkg-note">
              <dt>Of which you pay your baker directly</dt>
              <dd>{money(view.paidDirectCents)}</dd>
            </div>
          )}
        </dl>
        {view.budgetCents !== null && <BudgetBar total={view.totalCents} budget={view.budgetCents} firm={view.budgetFirm} />}
        <p className="pkg-promise">{promise}</p>
      </section>

      {stage === "draft" && (
        <div className="pkg-cta stack">
          {view.needsSize && <p className="fine pkg-cta-note">Pick a decor size above to hold your date.</p>}
          <button type="button" className="primary pkg-cta-btn" disabled={pending || view.needsSize} onClick={() => start(async () => setView(await holdMyDate()))}>
            <span className="pkg-cta-main">Hold my date</span>
            <span className="pkg-cta-sub">Free, nothing to pay yet</span>
          </button>
          <p className="fine pkg-cta-note">I&apos;ll confirm your pros by {view.promiseText}.</p>
        </div>
      )}
      {stage === "ready" && (
        <div className="pkg-cta stack">
          <Link className="primary pkg-cta-btn as-button" href="/plan/book">
            <span className="pkg-cta-main">Book by {view.holdUntilText}</span>
            <span className="pkg-cta-sub">
              {money(view.depositCents)} today by Zelle · {money(view.totalCents)} total
            </span>
          </Link>
          <p className="fine pkg-cta-note">Full refund if you cancel within {view.refundHours} hours of booking</p>
        </div>
      )}
    </div>
  );
}

const WORK_WHO: Record<string, string> = { decor: "decorator", cake: "baker", activities: "activity host", photography: "photographer", makeup: "makeup pro", hair: "hair pro", rentals: "rentals pro", return_gifts: "return gifts pro" };

const OUR_PICK_LINE = "The welcome board makes the first photo at the door.";

function Line({
  line,
  options,
  busy,
  draft,
  onChoose,
  onSize,
  onRemove,
}: {
  line: HostLine;
  options: HostOption[];
  busy: boolean;
  draft: boolean;
  onChoose: (pkgId: string) => void;
  onSize: (key: string) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const id = `opts-${line.area}`;
  return (
    <li className="pkg-line">
      <div className="pkg-line-head">
        <span className="pkg-area">{line.label}</span>
        {line.sample && <span className="pkg-badge">Sample pro</span>}
      </div>
      <h3 className="pkg-name">{line.name}</h3>
      {line.includes && <p className="pkg-includes">{line.includes}</p>}
      <p className="pkg-who">{line.who}</p>
      {line.pastWork.length > 0 && (
        <figure className="pkg-work">
          <figcaption>Past work by your {WORK_WHO[line.area] ?? "pro"}</figcaption>
          <ul>
            {line.pastWork.map((id, i) => (
              <li key={id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- private photo served by our own route */}
                <img src={`/plan/package/work/${id}`} alt={`Past work ${i + 1}`} loading="lazy" width={96} height={96} />
              </li>
            ))}
          </ul>
        </figure>
      )}
      {line.where && <p className="pkg-where">At their place in {line.where}, before the party. You&apos;ll get the address once you book.</p>}
      {line.why.length > 0 && (
        <ul className="pkg-why" aria-label="Why this">
          {line.why.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {line.sizes.length > 1 && line.size ? (
        <DecorSize line={line} busy={busy} draft={draft} onSize={onSize} />
      ) : line.sizes.length > 1 ? (
        <fieldset className="pkg-sizes">
          <legend>{line.size ? "Your size" : "Pick a size"}</legend>
          {line.sizes.map((z) => (
            <button key={z.key} type="button" className="pkg-size" aria-pressed={line.size === z.key} disabled={busy || !draft} onClick={() => onSize(z.key)}>
              {z.ourPick && <span className="pkg-badge pkg-ourpick">Our pick</span>}
              <span className="pkg-size-name">{z.label}</span>
              <span className="pkg-size-price">{money(z.priceCents)}</span>
              {z.ourPick && <span className="pkg-size-note">{OUR_PICK_LINE}</span>}
            </button>
          ))}
          {line.travelCents > 0 && <p className="fine">Prices include {money(line.travelCents)} travel.</p>}
        </fieldset>
      ) : (
        <p className="pkg-price">
          {money(line.priceCents)}
          {line.travelCents > 0 && <span className="pkg-travel"> including {money(line.travelCents)} travel</span>}
        </p>
      )}
      {line.addOn && draft && (
        <button type="button" className="linkish" disabled={busy} onClick={onRemove}>
          Take {line.label.toLowerCase()} out
        </button>
      )}
      {options.length > 0 && (
        <>
          <button type="button" className="linkish" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            {open ? "Hide other choices" : `See ${options.length} other ${options.length === 1 ? "choice" : "choices"}`}
          </button>
          {open && (
            <ul id={id} className="pkg-options">
              {options.map((o) => (
                <li key={o.pkgId} className="pkg-option">
                  <div>
                    <p className="pkg-option-name">
                      {o.name}
                      {o.sample && <span className="pkg-badge">Sample pro</span>}
                    </p>
                    {o.includes && <p className="pkg-includes">{o.includes}</p>}
                    <p className="pkg-option-price">
                      {money(o.priceCents)} <span>({diff(o.priceCents - line.priceCents)})</span>
                    </p>
                  </div>
                  <button type="button" className="chip" disabled={busy} onClick={() => onChoose(o.pkgId)} aria-label={`Choose ${o.name}, ${money(o.priceCents)}`}>
                    Choose
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </li>
  );
}

function BudgetBar({ total, budget, firm }: { total: number; budget: number; firm: boolean | null }) {
  const over = total > budget;
  const pct = Math.min(100, Math.round((total / budget) * 100));
  return (
    <div className={over ? "pkg-budget over" : "pkg-budget"}>
      <div className="pkg-budget-track" role="meter" aria-valuemin={0} aria-valuemax={budget / 100} aria-valuenow={total / 100} aria-label="Total against your budget">
        <span style={{ width: `${pct}%` }} />
      </div>
      <p>
        {over
          ? `${money(total - budget)} over your ${firm ? "firm" : "flexible"} budget of ${money(budget)}.`
          : `${money(budget - total)} under your ${firm ? "firm" : "flexible"} budget of ${money(budget)}.`}
      </p>
    </div>
  );
}

/** Flow 10: photography offered switched off, with one soft line. */
function AddOn({ addOn, busy, onAdd }: { addOn: HostAddOn; busy: boolean; onAdd: () => void }) {
  return (
    <section className="pkg-line pkg-addon" aria-label={`Add ${addOn.label.toLowerCase()}`}>
      <div className="pkg-line-head">
        <span className="pkg-area">{addOn.label}</span>
        <span className="pkg-badge">Add-on</span>
      </div>
      <p>{addOn.line}</p>
      <h3 className="pkg-name">{addOn.name}</h3>
      {addOn.includes && <p className="pkg-includes">{addOn.includes}</p>}
      <button type="button" className="chip" disabled={busy} onClick={onAdd}>
        Add {addOn.label.toLowerCase()} · {money(addOn.priceCents)}
      </button>
    </section>
  );
}

/**
 * Flow 10 part 4 (founder, 2026-12-15): the full decor set comes picked. If the family hesitates, a quiet
 * "Feels like a lot?" offers the backdrop and cake stand only, with exactly how much less (code's numbers).
 */
function DecorSize({ line, busy, draft, onSize }: { line: HostLine; busy: boolean; draft: boolean; onSize: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  const full = line.sizes.find((z) => z.key === "full_cents");
  const small = line.sizes.find((z) => z.key === "backdrop_cents");
  const cur = line.sizes.find((z) => z.key === line.size)!;
  const saving = full && small ? full.priceCents - small.priceCents : 0;
  return (
    <div className="pkg-decor-size stack">
      <p className="pkg-size-current">
        <span className="pkg-size-name">{cur.label}</span>
        <span className="pkg-price">{money(cur.priceCents)}</span>
      </p>
      {line.travelCents > 0 && <p className="fine">Including {money(line.travelCents)} travel.</p>}
      {draft && full && small && saving > 0 && line.size === "full_cents" && (
        <>
          <button type="button" className="linkish" aria-expanded={open} onClick={() => setOpen(!open)}>
            Feels like a lot?
          </button>
          {open && (
            <div className="pkg-simpler stack">
              <p>You can keep it simpler with just the backdrop and cake stand, and skip the welcome board and arch. That&apos;s {money(saving)} less.</p>
              <button type="button" className="secondary" disabled={busy} onClick={() => onSize("backdrop_cents")}>
                Keep it simpler · {money(small.priceCents)}
              </button>
            </div>
          )}
        </>
      )}
      {draft && full && small && line.size === "backdrop_cents" && (
        <button type="button" className="linkish" disabled={busy} onClick={() => onSize("full_cents")}>
          Add the welcome board and arch back · {money(saving)} more
        </button>
      )}
    </div>
  );
}
