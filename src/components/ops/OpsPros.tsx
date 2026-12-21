"use client";
// Pros and prices (slice 7a): the list, import from the rate-card workbook (preview first), download,
// and add a pro by hand.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { approvedPros, previewImport, prosList, runImport, signOutOps, type ApprovedProView, type ImportPreview } from "@/app/ops/actions";
import { OpsApprovedPros } from "./OpsApprovedPros";
import type { ProRow } from "@/ops/price-table";

export function OpsPros() {
  const [data, setData] = useState<{ email: string; pros: ProRow[] } | null | undefined>(undefined);
  const [approved, setApproved] = useState<ApprovedProView[]>([]);
  const [pending, start] = useTransition();
  const router = useRouter();
  const reload = () =>
    start(async () => {
      const [list, ok] = await Promise.all([prosList(), approvedPros()]);
      setData(list);
      setApproved(ok ?? []);
    });
  useEffect(reload, []);
  useEffect(() => {
    if (data === null) router.replace("/ops/signin");
  }, [data, router]);

  if (data === undefined) return <p className="plan-loading" role="status">Loading…</p>;
  if (data === null) return <p className="plan-loading">Please sign in.</p>;

  const real = data.pros.filter((p) => !p.sample);
  const sample = data.pros.filter((p) => p.sample);
  return (
    <div className="stack">
      <div className="ops-bar">
        <p className="fine">Signed in as {data.email}</p>
        <button type="button" className="linkish" onClick={() => start(async () => { await signOutOps(); router.replace("/ops/signin"); })}>
          Sign out
        </button>
      </div>

      <OpsApprovedPros pros={approved} />

      <section className="plan-widget stack" aria-labelledby="pros-title">
        <div className="ops-bar">
          <h2 id="pros-title" className="ops-title">Your rate card: pros you added ({real.length})</h2>
          <Link className="primary as-button ops-small" href="/ops/pros/new">
            Add a pro
          </Link>
        </div>
        {real.length === 0 ? (
          <p className="fine">No pilot pros yet. Add one, or import your rate card below.</p>
        ) : (
          <ProTable pros={real} />
        )}
        <p className="fine">
          Download the table to edit it in your sheet, then import it again:{" "}
          <a className="linkish" href="/ops/export/vendors.csv">
            Vendors.csv
          </a>{" "}
          <a className="linkish" href="/ops/export/options.csv">
            Options.csv
          </a>
        </p>
      </section>

      <Import onDone={reload} busy={pending} />

      {sample.length > 0 && (
        <details className="plan-widget">
          <summary>Sample pros for demos ({sample.length}, local only)</summary>
          <p className="fine">Made-up pros so the package can be tried. Tap one to change it. They never go into a download or onto the live site.</p>
          <ProTable pros={sample} />
        </details>
      )}
    </div>
  );
}

function ProTable({ pros }: { pros: ProRow[] }) {
  return (
    <div className="ops-table-wrap">
      <table className="ops-table">
        <thead>
          <tr>
            <th scope="col">Pro</th>
            <th scope="col">Category</th>
            <th scope="col">Areas</th>
            <th scope="col">Price options</th>
          </tr>
        </thead>
        <tbody>
          {pros.map((p) => (
            <tr key={p.id}>
              <td>
                {p.sheetId ? <Link href={`/ops/pros/${encodeURIComponent(p.sheetId)}`}>{p.name}</Link> : p.name}
                {p.sheetId && <span className="fine"> {p.sheetId}</span>}
              </td>
              <td>{p.category}</td>
              <td>{p.cities.length ? p.cities.join(", ") : p.miles ? `${p.miles} miles` : ""}</td>
              <td>{p.prices}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Import({ onDone, busy }: { onDone: () => void; busy: boolean }) {
  const [files, setFiles] = useState<{ vendors: string; options: string }>({ vendors: "", options: "" });
  const [names, setNames] = useState<{ vendors: string; options: string }>({ vendors: "", options: "" });
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [pending, start] = useTransition();
  const read = (which: "vendors" | "options") => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    setPreview(null);
    setFiles((x) => ({ ...x, [which]: "" }));
    setNames((x) => ({ ...x, [which]: f?.name ?? "" }));
    if (f) {
      const text = await f.text();
      setFiles((x) => ({ ...x, [which]: text }));
    }
  };
  const ready = !!(files.vendors || files.options);
  return (
    <section className="plan-widget stack" aria-labelledby="import-title">
      <h2 id="import-title" className="ops-title">Import your rate card</h2>
      <p className="fine">
        In your sheet, download each tab as CSV (File, Download, Comma-separated values), then add them here. Grey example rows are skipped. Nothing changes until you
        tap Import.
      </p>
      <label htmlFor="imp-vendors">Vendors tab (CSV)</label>
      <input id="imp-vendors" type="file" accept=".csv,text/csv" onChange={read("vendors")} />
      <label htmlFor="imp-options">Options tab (CSV)</label>
      <input id="imp-options" type="file" accept=".csv,text/csv" onChange={read("options")} />
      <button type="button" className="chip" disabled={!ready || pending || busy} onClick={() => start(async () => setPreview(await previewImport(files.vendors, files.options)))}>
        Check the files
      </button>

      {preview && (
        <div className="ops-preview stack" role="status">
          {preview.done ? (
            <p className="ops-ok">
              Imported {preview.done.pros} {preview.done.pros === 1 ? "pro" : "pros"} and {preview.done.options} {preview.done.options === 1 ? "price" : "prices"}.
            </p>
          ) : (
            <>
              <Summary label="New pros" items={preview.addPros} />
              <Summary label="Pros to update" items={preview.updatePros} />
              <Summary label="New prices" items={preview.addOptions} />
              <Summary label="Prices to update" items={preview.updateOptions} />
              {preview.skipped > 0 && <p className="fine">{preview.skipped} example rows skipped.</p>}
              {preview.problems.length > 0 ? (
                <div role="alert">
                  <p className="plan-error">Fix these in your sheet first, then add the files again:</p>
                  <ul className="ops-problems">
                    {preview.problems.map((p, i) => (
                      <li key={i}>
                        {p.tab}
                        {p.row ? `, row ${p.row}` : ""}: {p.message}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <button
                  type="button"
                  className="primary"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await runImport(files.vendors, files.options);
                      setPreview(r);
                      if (r.done) onDone();
                    })
                  }
                >
                  Import
                </button>
              )}
            </>
          )}
          {names.vendors || names.options ? <p className="fine">Files: {[names.vendors, names.options].filter(Boolean).join(", ")}</p> : null}
        </div>
      )}
    </section>
  );
}

function Summary({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <details>
      <summary>
        {label}: {items.length}
      </summary>
      <ul>
        {items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </details>
  );
}
