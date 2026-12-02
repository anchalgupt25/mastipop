"use client";
// The host's package (flow 03): one line per area with a reason from their own words, other choices
// to swap in, the budget bar, the $0 fee line and the price promise. Every number comes from the
// server's package snapshot.
import { useEffect, useState, useTransition } from "react";
import { loadPackage, pickOption, type HostLine, type HostOption, type PackageView } from "@/app/plan/package/actions";
import { PartyFlags, useReportFlags } from "./PartyFlags";

const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const diff = (c: number) => (c === 0 ? "Same price" : c > 0 ? `${money(c)} more` : `${money(-c)} less`);

export function PackageScreen({ promise }: { promise: string }) {
  const [view, setView] = useState<PackageView | null>(null);
  const [pending, start] = useTransition();
  useReportFlags(view?.flags);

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

  return (
    <div className="stack pkg">
      <PartyFlags flags={view.flags} />
      <div>
        <h1 className="pkg-title">{view.title}</h1>
        <p className="pkg-status">Your draft package. Change anything you like.</p>
      </div>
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
          <Line key={l.area} line={l} options={view.options[l.area] ?? []} busy={pending} onChoose={(id) => choose(l.area, id)} />
        ))}
      </ul>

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
              <dd>{money(l.priceCents)}</dd>
            </div>
          ))}
          <div className="pkg-row">
            <dt>MastiPop fee</dt>
            <dd>{money(view.feeCents)}</dd>
          </div>
          <div className="pkg-row pkg-sum">
            <dt>Total</dt>
            <dd>{money(view.totalCents)}</dd>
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
    </div>
  );
}

function Line({ line, options, busy, onChoose }: { line: HostLine; options: HostOption[]; busy: boolean; onChoose: (pkgId: string) => void }) {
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
      {line.why.length > 0 && (
        <ul className="pkg-why" aria-label="Why this">
          {line.why.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <p className="pkg-price">
        {money(line.priceCents)}
        {line.travelCents > 0 && <span className="pkg-travel"> including {money(line.travelCents)} travel</span>}
      </p>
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
