"use client";
// Approved pros by category (flow 09, Pros and prices): every approved pro, from the app or added
// here, with the founder's level and tags. Filter by category, search by name, email or tag.
import Link from "next/link";
import { useMemo, useState } from "react";
import type { ApprovedProView } from "@/app/ops/actions";
import { groupByCategory, matchesPro, SERVICE_LABEL } from "@/ops/approved-pros-view";
import { LEVEL_LABEL, TAG_TYPES, splitTag } from "@/ops/pro-tags";

const TYPE_LABEL: Record<string, string> = Object.fromEntries(TAG_TYPES.map((t) => [t.id, t.label]));

export function OpsApprovedPros({ pros }: { pros: ApprovedProView[] }) {
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const all = useMemo(() => groupByCategory(pros), [pros]);
  const groups = useMemo(
    () => groupByCategory(pros.filter((p) => (!category || p.category === category) && matchesPro(p, query))),
    [pros, category, query],
  );
  const people = new Set(pros.map((p) => p.vendorId)).size;

  return (
    <section className="plan-widget stack" aria-labelledby="approved-title">
      <h1 id="approved-title" className="ops-title">
        Approved pros ({people})
      </h1>
      <p className="fine">Everyone you approved, from the app or added here, by category. A pro who does more than one thing is listed under each. Only you see levels and tags.</p>
      {pros.length === 0 ? (
        <p className="fine">No approved pros yet. Approve one in New pros, or add one below.</p>
      ) : (
        <>
          <div className="chips" role="group" aria-label="Category">
            <button type="button" className="chip" aria-pressed={category === null} onClick={() => setCategory(null)}>
              All
            </button>
            {all.map((g) => (
              <button key={g.category} type="button" className="chip" aria-pressed={category === g.category} onClick={() => setCategory(category === g.category ? null : g.category)}>
                {g.label} ({g.pros.length})
              </button>
            ))}
          </div>
          <label htmlFor="approved-search">Find a pro</label>
          <p className="fine" id="approved-search-hint">By name, email, city or tag</p>
          <input id="approved-search" aria-describedby="approved-search-hint" type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
          {groups.length === 0 && <p className="fine">No pros match.</p>}
          {groups.map((g) => (
            <div key={g.category} className="stack">
              <h2 className="ops-subtitle">
                {SERVICE_LABEL[g.category]} ({g.pros.length})
              </h2>
              <div className="ops-table-wrap">
                <table className="ops-table">
                  <thead>
                    <tr>
                      <th scope="col">Pro</th>
                      <th scope="col">Level</th>
                      <th scope="col">Tags</th>
                      <th scope="col">Areas</th>
                      <th scope="col">Prices</th>
                      <th scope="col">Approved</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.pros.map((p) => (
                      <tr key={p.serviceId}>
                        <td>
                          <Link href={p.sheetId ? `/ops/pros/${encodeURIComponent(p.sheetId)}` : `/ops/review/${p.vendorId}`}>{p.name}</Link>
                          <span className="fine ops-block">
                            {[p.contactName, p.email].filter(Boolean).join(" · ")}
                            {p.joined === "ops" ? ` · added by you (${p.sheetId})` : " · signed up in the app"}
                            {p.sample ? " · sample" : ""}
                          </span>
                        </td>
                        <td>{p.level ? LEVEL_LABEL[p.level] : <span className="fine">Not set</span>}</td>
                        <td>
                          <Tags tags={p.tags} />
                        </td>
                        <td>{p.areas}</td>
                        <td>{p.prices}</td>
                        <td>{p.approvedText ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

function Tags({ tags }: { tags: string[] }) {
  if (!tags.length) return <span className="fine">None yet</span>;
  const byType = new Map<string, string[]>();
  for (const t of tags) {
    const { type, word } = splitTag(t);
    byType.set(type, [...(byType.get(type) ?? []), word]);
  }
  return (
    <ul className="ops-tag-list">
      {[...byType].map(([type, words]) => (
        <li key={type}>
          <span className="fine">{TYPE_LABEL[type] ?? type}:</span> {words.join(", ")}
        </li>
      ))}
    </ul>
  );
}
