"use client";
// Parents' waitlist in /ops: everyone who joined at mastipop.com/waitlist, newest first. Counts by
// city, party month and source, then every parent with their contact details. Download as a CSV.
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { hostWaitlist, type OpsWaitlistEntry } from "@/app/ops/actions";

function countBy(rows: OpsWaitlistEntry[], pick: (r: OpsWaitlistEntry) => string | null): [string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = pick(r) ?? "Not given";
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

const BREAKDOWNS: { title: string; pick: (r: OpsWaitlistEntry) => string | null }[] = [
  { title: "City", pick: (r) => r.city },
  { title: "Party month", pick: (r) => r.partyMonth },
  { title: "Source", pick: (r) => r.source },
];

export function OpsWaitlist() {
  const [rows, setRows] = useState<OpsWaitlistEntry[] | null | undefined>(undefined);
  const [, start] = useTransition();
  const router = useRouter();
  useEffect(() => start(async () => setRows(await hostWaitlist())), []);
  useEffect(() => {
    if (rows === null) router.replace("/ops/signin");
  }, [rows, router]);

  if (rows === undefined)
    return (
      <p className="plan-loading" role="status">
        Loading…
      </p>
    );
  if (rows === null) return <p className="plan-loading">Please sign in.</p>;

  const okToEmail = rows.filter((r) => r.marketingOk).length;
  return (
    <div className="stack">
      <div className="ops-bar">
        <h1 className="ops-title">Parents waitlist ({rows.length})</h1>
        <a className="linkish" href="/ops/export/waitlist.csv">
          Download CSV
        </a>
      </div>
      <p className="fine">
        From mastipop.com/waitlist. {okToEmail} of {rows.length} said yes to news by email.
      </p>
      {rows.length === 0 ? (
        <p className="fine">No parents yet. They show here as soon as someone joins the waitlist.</p>
      ) : (
        <>
          <div className="ops-counts">
            {BREAKDOWNS.map((b) => (
              <section key={b.title} className="plan-widget" aria-label={`Parents by ${b.title.toLowerCase()}`}>
                <h2 className="ops-option-name">{b.title}</h2>
                <table className="ops-table">
                  <tbody>
                    {countBy(rows, b.pick).map(([k, n]) => (
                      <tr key={k}>
                        <td>{k}</td>
                        <td className="ops-num">{n}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ))}
          </div>
          <div className="ops-table-wrap">
            <table className="ops-table">
              <thead>
                <tr>
                  <th scope="col">Signed up</th>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Mobile</th>
                  <th scope="col">City</th>
                  <th scope="col">Party month</th>
                  <th scope="col">Source</th>
                  <th scope="col">News by email</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.signedUpText}</td>
                    <td>{r.name}</td>
                    <td>
                      <a href={`mailto:${r.email}`}>{r.email}</a>
                    </td>
                    <td>{r.phone ? <a href={`tel:${r.phone}`}>{r.phone}</a> : "—"}</td>
                    <td>{r.city}</td>
                    <td>{r.partyMonth ?? "—"}</td>
                    <td>
                      {r.source}
                      {r.utm && (
                        <>
                          <br />
                          <span className="fine">{r.utm}</span>
                        </>
                      )}
                    </td>
                    <td>{r.marketingOk ? "Yes" : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
