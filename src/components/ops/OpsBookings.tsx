"use client";
// Bookings in /ops (flow 09, pilot): approve a held package, record each pro's yes (by phone in the
// pilot), and record host payments by hand. The founder sees pro names, what each pro gets and the
// commission; the host never does.
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { approveBooking, bookingsList, cancelTestRunAction, proSaidYes, recordHostPayment, type OpsBooking } from "@/app/ops/actions";

const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const STATE_WORDS: Record<string, string> = {
  PACKAGE_REVIEW: "Review Mia's pick",
  PACKAGE_SHOWN: "With the parent",
  HELD: "Held: approve to ask pros",
  APPROVED: "Approved",
  SOURCING: "Asking pros",
  NEEDS_ATTENTION: "Needs attention",
  CONFIRMED: "Pros confirmed: waiting for the host to book",
  BOOKED: "Booked",
  EXPIRED: "Hold ended",
  INTAKE: "Planning with Mia",
};
const KIND: Record<string, string> = { deposit: "Deposit", pre_party: "Before the party", party_day: "Party day", direct: "Paid to baker directly", refund: "Refund" };

export function OpsBookings() {
  const [list, setList] = useState<OpsBooking[] | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const router = useRouter();
  const reload = () => start(async () => setList(await bookingsList()));
  useEffect(reload, []);
  useEffect(() => {
    if (list === null) router.replace("/ops/signin");
  }, [list, router]);
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : (r.error ?? "That didn't work."));
      setList(await bookingsList());
    });

  if (list === undefined) return <p className="plan-loading" role="status">Loading…</p>;
  if (list === null) return <p className="plan-loading">Please sign in.</p>;

  return (
    <div className="stack">
      {/* Test runs stay out of the count (decisions 2026-12-22). */}
      <h1 className="ops-title">
        Bookings ({list.filter((b) => !b.testRun).length}){list.some((b) => b.testRun) ? ` · ${list.filter((b) => b.testRun).length} test ${list.filter((b) => b.testRun).length === 1 ? "run" : "runs"}` : ""}
      </h1>
      {done && <p role="status">{done}</p>}
      {list.some((b) => b.state === "PACKAGE_REVIEW") && (
        <p role="status">
          <strong>{list.filter((b) => b.state === "PACKAGE_REVIEW").length} waiting for your review.</strong> The parent sees their package once you approve it.
        </p>
      )}
      {error && (
        <p className="plan-error" role="alert">
          {error}
        </p>
      )}
      {list.length === 0 && <p className="fine">No packages yet. Each one shows here for your review when a parent finishes planning with Mia.</p>}
      {list.map((b) => (
        <section key={b.id} className="plan-widget stack" aria-labelledby={`b-${b.id}`}>
          <div className="ops-bar">
            <h2 id={`b-${b.id}`} className="ops-title">
              <Link href={`/ops/bookings/${b.id}`}>
                #{b.ref ?? "—"} · {b.partyDate ?? "no date"} · {b.zip ?? ""}
              </Link>
              {b.testRun && <span className="ops-test-tag">Test</span>}
            </h2>
            <span className="fine">{STATE_WORDS[b.state] ?? b.state}</span>
          </div>
          <p className="fine">
            {b.kids ?? "?"} kids · {b.hostEmail ?? "no email"} · total {money(b.totalCents)}, MastiPop collects {money(b.collectedCents)}
            {b.state === "PACKAGE_REVIEW" && b.reviewDueText ? ` · package promised by ${b.reviewDueText}` : ""}
            {b.promisedText && b.state !== "BOOKED" ? ` · promised by ${b.promisedText}` : ""}
            {b.holdUntilText && b.state === "CONFIRMED" ? ` · hold until ${b.holdUntilText}` : ""}
          </p>
          <div className="ops-table-wrap">
            <table className="ops-table">
              <thead>
                <tr>
                  <th scope="col">Area</th>
                  <th scope="col">Pro and option</th>
                  <th scope="col">Host pays</th>
                  <th scope="col">Pro gets</th>
                  <th scope="col">Commission</th>
                  <th scope="col">Pro said yes?</th>
                </tr>
              </thead>
              <tbody>
                {b.lines.map((l) => (
                  <tr key={l.area}>
                    <td>{l.area}</td>
                    <td>
                      {l.vendor}
                      {l.sample && <span className="fine"> (sample)</span>}
                      <br />
                      <span className="fine">{l.name}</span>
                    </td>
                    <td>{money(l.hostLineCents)}</td>
                    <td>{money(l.vendorOfferCents)}</td>
                    <td>{l.paidDirect ? "Paid direct" : money(l.hostLineCents - l.vendorOfferCents)}</td>
                    <td>
                      {l.state === "SOURCING" && l.jobId ? (
                        <button type="button" className="chip" disabled={pending} onClick={() => act(() => proSaidYes(l.jobId!))} aria-label={`${l.vendor} said yes`}>
                          Said yes
                        </button>
                      ) : l.state === "HELD" || l.state === "BOOKED" ? (
                        "Yes"
                      ) : (
                        <span className="fine">{l.state === "not asked" ? "Not asked yet" : l.state}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(b.state === "PACKAGE_REVIEW" || b.state === "PACKAGE_SHOWN" || ["HELD", "SOURCING", "NEEDS_ATTENTION"].includes(b.state)) && (
            <Link className={b.state === "PACKAGE_REVIEW" ? "primary as-button" : "linkish"} href={`/ops/bookings/${b.id}`}>
              {b.state === "PACKAGE_REVIEW" ? "Review and approve" : "See or change pros"}
            </Link>
          )}
          {b.state === "HELD" && (
            <button type="button" className="primary" disabled={pending} onClick={() => act(() => approveBooking(b.id))}>
              Approve and ask the pros
            </button>
          )}
          {b.testRun &&
            (confirmCancel === b.id ? (
              <div className="stack">
                <p>Cancel this test run? Any asks still open are cancelled, and each pro who heard about it gets a short &ldquo;test is over&rdquo; message.</p>
                <div className="chips">
                  <button
                    type="button"
                    className="primary"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        const r = await cancelTestRunAction(b.id);
                        setConfirmCancel(null);
                        setError(r.ok ? null : (r.error ?? "That didn't work."));
                        setDone(r.ok ? `Test run #${b.ref ?? ""} cancelled. ${r.told ? `${r.told} ${r.told === 1 ? "pro was" : "pros were"} told.` : "No pros had heard about it."}` : null);
                        setList(await bookingsList());
                      })
                    }
                  >
                    Yes, cancel it
                  </button>
                  <button type="button" className="chip" disabled={pending} onClick={() => setConfirmCancel(null)}>
                    Keep it
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="chip" disabled={pending} onClick={() => setConfirmCancel(b.id)}>
                Cancel test run
              </button>
            ))}
          {b.payments.length > 0 && (
            <div className="stack">
              <h3 className="ops-option-name">Payments</h3>
              {b.payments.map((p) => (
                <PaymentRow key={p.id} p={p} busy={pending} onRecord={(ref, dollars) => act(() => recordHostPayment(p.id, ref, dollars))} />
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

function PaymentRow({ p, busy, onRecord }: { p: OpsBooking["payments"][number]; busy: boolean; onRecord: (ref: string, dollars: string) => void }) {
  const [ref, setRef] = useState("");
  const [amount, setAmount] = useState((p.amountCents / 100).toFixed(p.amountCents % 100 ? 2 : 0));
  const direct = p.payee === "vendor_direct";
  return (
    <div className="ops-option">
      <div>
        <p className="ops-option-name">
          {KIND[p.kind] ?? p.kind}: {money(p.amountCents)}
        </p>
        <p className="fine">
          {p.status === "received" ? `Received · ${p.reference}` : `Due ${p.dueText}`}
          {p.hostConfirmed && p.status !== "received" ? (direct ? " · host says they paid the baker" : " · host says it's sent") : ""}
        </p>
      </div>
      {p.status !== "received" && (
        <form
          className="chips"
          onSubmit={(e) => {
            e.preventDefault();
            onRecord(ref, amount);
          }}
        >
          <label className="sr-only" htmlFor={`ref-${p.id}`}>
            {direct ? "How the baker confirmed" : "Zelle confirmation"}
          </label>
          <input id={`ref-${p.id}`} className="ops-inline" value={ref} onChange={(e) => setRef(e.target.value)} placeholder={direct ? "Baker confirmed by…" : "Zelle confirmation"} />
          <label className="sr-only" htmlFor={`amt-${p.id}`}>
            Amount in dollars
          </label>
          <input id={`amt-${p.id}`} className="ops-inline ops-amount" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
          <button type="submit" className="chip" disabled={busy || !ref.trim()}>
            {direct ? "Baker received" : "Record payment"}
          </button>
        </form>
      )}
    </div>
  );
}
