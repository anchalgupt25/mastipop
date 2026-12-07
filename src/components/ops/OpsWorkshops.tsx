"use client";
// Workshops in /ops: everyone who signed up on /workshops, newest first, kept apart from the party
// waitlist and the pros. Counts by source, subject, city and stage, then every sign-up with its
// optional step-2 answers. Download all of it as a CSV.
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { workshopSignups, type OpsWorkshopSignup } from "@/app/ops/actions";

function countBy(rows: OpsWorkshopSignup[], pick: (r: OpsWorkshopSignup) => string | null): [string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = pick(r) ?? "Not answered";
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

const BREAKDOWNS: {
  title: string;
  pick: (r: OpsWorkshopSignup) => string | null;
}[] = [
  { title: "Source", pick: (r) => r.source },
  { title: "Teaches", pick: (r) => r.teach },
  { title: "City", pick: (r) => r.city },
  { title: "Teaching today", pick: (r) => r.stage },
];

export function OpsWorkshops() {
  const [rows, setRows] = useState<OpsWorkshopSignup[] | null | undefined>(undefined);
  const [, start] = useTransition();
  const router = useRouter();
  useEffect(() => start(async () => setRows(await workshopSignups())), []);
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

  const answered = rows.filter((r) => r.stage || r.blocker || r.venue || r.phone).length;
  return (
    <div className="stack">
      <div className="ops-bar">
        <h1 className="ops-title">Workshops sign-ups ({rows.length})</h1>
        <a className="linkish" href="/ops/export/workshops.csv">
          Download CSV
        </a>
      </div>
      <p className="fine">
        From mastipop.com/workshops. {answered} of {rows.length} answered the follow-up questions. Visitor numbers are in Vercel Analytics (Web Analytics, page /workshops).
      </p>
      {rows.length === 0 ? (
        <p className="fine">No sign-ups yet. They show here as soon as someone taps Get early access.</p>
      ) : (
        <>
          <div className="ops-counts">
            {BREAKDOWNS.map((b) => (
              <section key={b.title} className="plan-widget" aria-label={`Sign-ups by ${b.title.toLowerCase()}`}>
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
                  <th scope="col">Email</th>
                  <th scope="col">Teaches</th>
                  <th scope="col">City</th>
                  <th scope="col">Source</th>
                  <th scope="col">Teaching today</th>
                  <th scope="col">Hardest right now</th>
                  <th scope="col">Would host at</th>
                  <th scope="col">Mobile</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.signedUpText}</td>
                    <td>
                      <a href={`mailto:${r.email}`}>{r.email}</a>
                    </td>
                    <td>{r.teach}</td>
                    <td>{r.city}</td>
                    <td>
                      {r.source}
                      {r.utm && (
                        <>
                          <br />
                          <span className="fine">{r.utm}</span>
                        </>
                      )}
                    </td>
                    <td>{r.stage ?? "—"}</td>
                    <td>{r.blocker ?? "—"}</td>
                    <td>{r.venue ?? "—"}</td>
                    <td>{r.phone ?? "—"}</td>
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
