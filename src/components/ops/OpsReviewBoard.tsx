"use client";
// New pros in /ops: everyone who signed up in the pro app, newest first, grouped by what the founder
// needs to do. Opening a row shows the profile with Approve, Decline and Ask for more.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { clearBlankDraftsAction, reviewBoard, type Board, type BoardRow } from "@/app/ops/actions";

export const STATE_WORDS: Record<string, string> = {
  STARTED: "Signing up",
  PROFILE_DRAFT: "Signing up",
  TERMS_ACCEPTED: "Agreed to terms",
  PRE_VETTED: "Checking",
  IN_REVIEW: "Waiting for review",
  NEEDS_INFO: "Asked for more",
  APPROVED: "Approved",
  ACTIVE: "Approved, has jobs",
  DECLINED: "Declined",
};
export const CHANNEL_WORDS = { sms: "Text", whatsapp: "WhatsApp" } as const;

const GROUPS: { title: string; empty: string; pick: (r: BoardRow) => boolean }[] = [
  { title: "Waiting for you", empty: "No one is waiting for review.", pick: (r) => r.state === "IN_REVIEW" },
  { title: "Asked for more", empty: "No open questions.", pick: (r) => r.state === "NEEDS_INFO" },
  { title: "Still signing up", empty: "No one is part way through.", pick: (r) => ["STARTED", "PROFILE_DRAFT", "TERMS_ACCEPTED", "PRE_VETTED"].includes(r.state) },
  { title: "Approved", empty: "No one approved yet.", pick: (r) => r.state === "APPROVED" || r.state === "ACTIVE" },
  { title: "Declined", empty: "No one declined.", pick: (r) => r.state === "DECLINED" },
];

export function OpsReviewBoard() {
  const [board, setBoard] = useState<Board | null | undefined>(undefined);
  const [cleared, setCleared] = useState<number | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  useEffect(() => start(async () => setBoard(await reviewBoard())), []);
  useEffect(() => {
    if (board === null) router.replace("/ops/signin");
  }, [board, router]);
  if (board === undefined) return <p className="plan-loading" role="status">Loading…</p>;
  if (board === null) return <p className="plan-loading">Please sign in.</p>;
  const { rows, blank } = board;
  const clear = () =>
    start(async () => {
      const r = await clearBlankDraftsAction();
      setCleared(r.removed);
      setBoard(await reviewBoard());
    });

  return (
    <div className="stack">
      <h1 className="ops-title">New pros ({rows.length})</h1>
      {(blank.total > 0 || cleared !== null) && (
        <div className="stack" aria-label="Blank sign-ups">
          {blank.total > 0 && (
            <p className="fine">
              Not shown: {blank.total} {blank.total === 1 ? "visit" : "visits"} to the pro page where nobody answered Mia yet.
              {blank.clearable < blank.total && " Ones from the last day stay, in case they're still on the page."}
            </p>
          )}
          {blank.clearable > 0 && (
            <div className="chips">
              <button type="button" className="chip" disabled={busy} onClick={clear}>
                Clear {blank.clearable} older than a day
              </button>
            </div>
          )}
          {cleared !== null && (
            <p role="status" className="fine">
              Cleared {cleared} blank {cleared === 1 ? "sign-up" : "sign-ups"}.
            </p>
          )}
        </div>
      )}
      {GROUPS.map((g) => {
        const list = rows.filter(g.pick);
        return (
          <section key={g.title} className="stack" aria-labelledby={`g-${g.title}`}>
            <h2 id={`g-${g.title}`} className="ops-option-name">
              {g.title} ({list.length})
            </h2>
            {list.length === 0 ? (
              <p className="fine">{g.empty}</p>
            ) : (
              <div className="ops-table-wrap">
                <table className="ops-table">
                  <thead>
                    <tr>
                      <th scope="col">Pro</th>
                      <th scope="col">Does</th>
                      <th scope="col">Signed up</th>
                      <th scope="col">Sent for review</th>
                      <th scope="col">Status</th>
                      <th scope="col">Reach by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <Link href={`/ops/review/${r.id}`}>{r.name}</Link>
                          {r.business && (
                            <>
                              <br />
                              <span className="fine">{r.business}</span>
                            </>
                          )}
                          {r.city && <span className="fine"> · {r.city}</span>}
                          {r.email && (
                            <>
                              <br />
                              <a className="fine" href={`mailto:${r.email}`}>
                                {r.email}
                              </a>
                            </>
                          )}
                        </td>
                        <td>{r.areas.join(", ") || <span className="fine">Not yet</span>}</td>
                        <td>{r.signedUpText}</td>
                        <td>
                          {r.submittedText ?? (
                            <span className="fine">
                              Not yet{r.stoppedAt ? ` · next: ${r.stoppedAt}` : ""} · last seen {r.lastActiveText}
                            </span>
                          )}
                        </td>
                        <td>
                          {STATE_WORDS[r.state] ?? r.state}
                          {r.proWroteLast && <strong className="ops-new"> · replied</strong>}
                          {r.toCheck > 0 && <strong className="ops-new"> · {r.toCheck} to check</strong>}
                        </td>
                        <td>{r.channel ? CHANNEL_WORDS[r.channel] : <span className="fine">Not chosen yet</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
