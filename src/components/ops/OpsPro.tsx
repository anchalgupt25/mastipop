"use client";
// One pilot pro and their prices, edited by hand. The fields and checks are the rate-card
// workbook's, so a pro added here downloads and imports like any other row.
import { ProTagsPanel } from "./ProTagsPanel";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { getPro, newSheetId, removePrice, saveOption, savePro, setProZelle, type OptionForm, type ProForm } from "@/app/ops/actions";
import type { RowProblem, SheetOption, SheetPro } from "@/ops/rate-card-sheet";

const CATEGORIES = ["Balloons & decor", "Cakes & desserts", "Kids' activities", "Party games", "Crafts & workshops", "Entertainers", "Face painting & henna", "Photo & video", "Return gifts", "Rentals", "Party makeup", "Party hair styling"];
const PERMITS = ["Not a baker", "CFO Class A", "CFO Class B", "Retail or commercial permit", "None yet"];
const RULES = ["Flat", "Tiered", "Per head", "Hourly"];
const TIERS = ["", "Simple", "Standard", "Premium", "Grand"];
const YES_NO = ["", "Yes", "No"];
const PERMIT_LABEL: Record<string, string> = { cfo_class_a: "CFO Class A", cfo_class_b: "CFO Class B", retail_permit: "Retail or commercial permit", none: "None yet" };
const RULE_LABEL: Record<string, string> = { flat: "Flat", tiered: "Tiered", per_head: "Per head", hourly: "Hourly" };
const yn = (b: boolean | null) => (b === null ? "" : b ? "Yes" : "No");
const dollars = (c: number | null) => (c === null ? "" : (c / 100).toFixed(c % 100 ? 2 : 0));
const cap = (s: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");

function proToForm(p: SheetPro): ProForm {
  return {
    "Vendor ID": p.sheetId,
    "Business name": p.businessName,
    "Contact name": p.contactName ?? "",
    "Phone (with country code)": p.phone ?? "",
    Email: p.email ?? "",
    "Instagram or website": p.link ?? "",
    "Main category": p.mainCategory,
    "Areas served (cities or ZIPs)": p.areasText,
    "Travel or delivery fee": p.travelText,
    "Usual lead time (days)": p.leadTimeDays === null ? "" : String(p.leadTimeDays),
    "Baker permit": p.bakerPermit ? PERMIT_LABEL[p.bakerPermit] : "Not a baker",
    "Open to custom or themed work?": yn(p.openToCustom),
    "Rate card link": p.rateCardLink ?? "",
    Notes: p.notes ?? "",
  };
}

function optionToForm(o: SheetOption): OptionForm {
  return {
    "Vendor ID": o.sheetId,
    "Vendor (auto)": "",
    Category: o.sheetCategory,
    "Option name": o.name,
    Tier: cap(o.tier),
    "What's included": o.includes ?? "",
    "Good for (kids or servings, up to)": o.capKids === null ? "" : String(o.capKids),
    "Ages (e.g. 3–8)": o.agesText,
    "Duration (minutes)": o.durationMin === null ? "" : String(o.durationMin),
    "Price rule": RULE_LABEL[o.priceRule],
    "Public price ($)": dollars(o.publicCents),
    "Extra per kid over the limit ($)": dollars(o.extraPerKidCents),
    "Minimum hours": o.minHours === null ? "" : String(o.minHours),
    "Extras and their prices": o.extras ?? "",
    "Can match a theme?": yn(o.themeable),
    "Lead time (days)": o.leadTimeDays === null ? "" : String(o.leadTimeDays),
    "Photo 1 link": o.photoLinks[0] ?? "",
    "Photo 2 link": o.photoLinks[1] ?? "",
    "Photo 3 link": o.photoLinks[2] ?? "",
    "OK to show photos to parents?": o.photoLinks.length ? yn(o.photosOk) : "",
    "Price for example party ($)": "",
    "Vendor receives ($)": "",
    Notes: o.notes ?? "",
  };
}

const blankOption = (sheetId: string, category: string): OptionForm => ({ ...optionToForm({ sheetId, sheetCategory: category, service: "decor", specialties: [], name: "", tier: null, includes: null, capKids: null, agesText: "", ages: null, durationMin: null, priceRule: "flat", publicCents: 0, extraPerKidCents: null, minHours: null, extras: null, themeable: null, leadTimeDays: null, photoLinks: [], photosOk: false, notes: null }), "Public price ($)": "" });

type Loaded = { pro: ProForm; options: (OptionForm & { pkgId: string })[]; isNew: boolean; sample?: boolean; zelle?: string | null; vendorId?: string };

export function OpsPro() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const [data, setData] = useState<Loaded | null | undefined>(undefined);
  const [pending, start] = useTransition();
  const router = useRouter();
  const load = () =>
    start(async () => {
      try {
        if (id === "new") {
          const sheetId = await newSheetId();
          setData({ pro: { ...proToForm({ sheetId, businessName: "", contactName: null, phone: null, email: null, link: null, mainCategory: "Balloons & decor", areasText: "", cities: [], miles: null, travelText: "", travel: null, leadTimeDays: null, bakerPermit: null, openToCustom: null, rateCardLink: null, notes: null }) }, options: [], isNew: true });
        } else {
          const d = await getPro(id);
          setData(d ? { pro: proToForm(d.pro), options: d.options.map((o) => ({ ...optionToForm(o), pkgId: o.pkgId })), isNew: false, sample: d.sample, zelle: d.zelle, vendorId: d.vendorId } : null);
        }
      } catch {
        router.replace("/ops/signin");
      }
    });
  // Load again only when the pro changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [id]);

  if (data === undefined) return <p className="plan-loading" role="status">Loading…</p>;
  if (data === null)
    return (
      <p>
        No pro with that ID. <Link href="/ops">Back to pros</Link>
      </p>
    );

  return (
    <div className="stack">
      <Link className="linkish" href="/ops">
        ← All pros
      </Link>
      {data.sample && (
        <p className="ops-devcode" role="note">
          Sample pro: made up for demos, local only. Changes show in the demo package straight away.
        </p>
      )}
      <ProEditor
        initial={data.pro}
        isNew={data.isNew}
        busy={pending}
        onSaved={(sheetId) => {
          if (data.isNew) router.replace(`/ops/pros/${encodeURIComponent(sheetId)}`);
          else load();
        }}
      />
      {!data.isNew && <ZelleEditor sheetId={data.pro["Vendor ID"]} initial={data.zelle ?? ""} />}
      {!data.isNew && data.vendorId && <ProTagsPanel vendorId={data.vendorId} />}
      {!data.isNew && (
        <section className="plan-widget stack" aria-labelledby="prices-title">
          <h2 id="prices-title" className="ops-title">Price options ({data.options.length})</h2>
          <p className="fine">Always the pro&apos;s public price. Hosts pay exactly this.</p>
          {data.options.map((o) => (
            <OptionEditor key={o.pkgId} initial={o} pkgId={o.pkgId} busy={pending} onSaved={load} />
          ))}
          <OptionEditor key={`new-${data.options.length}`} initial={blankOption(data.pro["Vendor ID"], data.pro["Main category"])} busy={pending} onSaved={load} />
        </section>
      )}
    </div>
  );
}

function Problems({ problems }: { problems: RowProblem[] }) {
  if (!problems.length) return null;
  return (
    <ul className="ops-problems" role="alert">
      {problems.map((p, i) => (
        <li key={i}>{p.message}</li>
      ))}
    </ul>
  );
}

function Field({ label, value, onChange, options, wide, hint, type }: { label: string; value: string; onChange: (v: string) => void; options?: string[]; wide?: boolean; hint?: string; type?: string }) {
  const fid = `f-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className={wide ? "ops-field wide" : "ops-field"}>
      <label htmlFor={fid}>{label}</label>
      {options ? (
        <select id={fid} value={value} onChange={(e) => onChange(e.target.value)}>
          {options.map((o) => (
            <option key={o} value={o}>
              {o || "—"}
            </option>
          ))}
        </select>
      ) : (
        <input id={fid} type={type ?? "text"} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
      {hint && <span className="fine">{hint}</span>}
    </div>
  );
}

function ProEditor({ initial, isNew, busy, onSaved }: { initial: ProForm; isNew: boolean; busy: boolean; onSaved: (sheetId: string) => void }) {
  const [f, setF] = useState(initial);
  const [problems, setProblems] = useState<RowProblem[]>([]);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const set = (k: keyof ProForm) => (v: string) => {
    setSaved(false);
    setF((x) => ({ ...x, [k]: v }));
  };
  return (
    <form
      className="plan-widget stack"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await savePro(f);
          if (r.ok) {
            setProblems([]);
            setSaved(true);
            onSaved(r.sheetId);
          } else setProblems(r.problems);
        });
      }}
    >
      <h1 className="ops-title">
        {isNew ? "Add a pro" : f["Business name"]} <span className="fine">{f["Vendor ID"]}</span>
      </h1>
      <div className="ops-grid">
        <Field label="Business name" value={f["Business name"]} onChange={set("Business name")} wide />
        <Field label="Contact name" value={f["Contact name"]} onChange={set("Contact name")} />
        <Field label="Phone (with country code)" value={f["Phone (with country code)"]} onChange={set("Phone (with country code)")} type="tel" />
        <Field label="Email" value={f.Email} onChange={set("Email")} type="email" />
        <Field label="Instagram or website" value={f["Instagram or website"]} onChange={set("Instagram or website")} />
        <Field label="Main category" value={f["Main category"]} onChange={set("Main category")} options={CATEGORIES} />
        <Field label="Areas served (cities or ZIPs)" value={f["Areas served (cities or ZIPs)"]} onChange={set("Areas served (cities or ZIPs)")} wide hint="Like: Fremont, Milpitas, San Jose · or 94536–94539 · or 20 miles" />
        <Field label="Travel or delivery fee" value={f["Travel or delivery fee"]} onChange={set("Travel or delivery fee")} wide hint="Like: Free in Fremont, $20 outside" />
        <Field label="Usual lead time (days)" value={f["Usual lead time (days)"]} onChange={set("Usual lead time (days)")} />
        <Field label="Baker permit" value={f["Baker permit"]} onChange={set("Baker permit")} options={PERMITS} />
        <Field label="Open to custom or themed work?" value={f["Open to custom or themed work?"]} onChange={set("Open to custom or themed work?")} options={YES_NO} />
        <Field label="Rate card link" value={f["Rate card link"]} onChange={set("Rate card link")} />
        <Field label="Notes" value={f.Notes} onChange={set("Notes")} wide />
      </div>
      <Problems problems={problems} />
      {saved && <p className="ops-ok" role="status">Saved.</p>}
      <button type="submit" className="primary" disabled={busy || pending}>
        {isNew ? "Add pro" : "Save pro"}
      </button>
    </form>
  );
}

function OptionEditor({ initial, pkgId, busy, onSaved }: { initial: OptionForm; pkgId?: string; busy: boolean; onSaved: () => void }) {
  const [f, setF] = useState(initial);
  const [open, setOpen] = useState(false);
  const [problems, setProblems] = useState<RowProblem[]>([]);
  const [pending, start] = useTransition();
  const set = (k: keyof OptionForm) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const rule = f["Price rule"];
  const unit = rule === "Per head" ? "per kid" : rule === "Hourly" ? "an hour" : "";
  if (!open) {
    return pkgId ? (
      <div className="ops-option">
        <div>
          <p className="ops-option-name">{initial["Option name"]}</p>
          <p className="fine">
            {initial.Category} · {initial["Price rule"]} · ${initial["Public price ($)"]} {unit}
            {rule === "Tiered" && ` up to ${initial["Good for (kids or servings, up to)"]} kids, then $${initial["Extra per kid over the limit ($)"]} per extra kid`}
            {rule === "Hourly" && `, ${initial["Minimum hours"]} hour minimum`}
          </p>
        </div>
        <div className="chips">
          <button type="button" className="chip" onClick={() => setOpen(true)} aria-label={`Edit ${initial["Option name"]}`}>
            Edit
          </button>
          <button
            type="button"
            className="chip"
            disabled={busy || pending}
            aria-label={`Remove ${initial["Option name"]}`}
            onClick={() => {
              if (window.confirm(`Remove "${initial["Option name"]}"? New packages won't offer it.`)) start(async () => { await removePrice(pkgId); onSaved(); });
            }}
          >
            Remove
          </button>
        </div>
      </div>
    ) : (
      <button type="button" className="chip" onClick={() => setOpen(true)}>
        Add a price
      </button>
    );
  }
  return (
    <form
      className="ops-option-form stack"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveOption(f, pkgId);
          if (r.ok) {
            setProblems([]);
            setOpen(false);
            onSaved();
          } else setProblems(r.problems);
        });
      }}
    >
      <div className="ops-grid">
        <Field label="Option name" value={f["Option name"]} onChange={set("Option name")} wide />
        <Field label="Category" value={f.Category} onChange={set("Category")} options={CATEGORIES} />
        <Field label="Tier" value={f.Tier} onChange={set("Tier")} options={TIERS} />
        <Field label="What's included" value={f["What's included"]} onChange={set("What's included")} wide />
        <Field label="Price rule" value={rule} onChange={set("Price rule")} options={RULES} />
        <Field label={`Public price ($)${unit ? ` ${unit}` : ""}`} value={f["Public price ($)"]} onChange={set("Public price ($)")} />
        <Field label={rule === "Tiered" ? "Up to how many kids" : "Good for (kids or servings, up to)"} value={f["Good for (kids or servings, up to)"]} onChange={set("Good for (kids or servings, up to)")} />
        {rule === "Tiered" && <Field label="Extra per kid over the limit ($)" value={f["Extra per kid over the limit ($)"]} onChange={set("Extra per kid over the limit ($)")} />}
        {rule === "Hourly" && <Field label="Minimum hours" value={f["Minimum hours"]} onChange={set("Minimum hours")} />}
        <Field label="Ages (e.g. 3–8)" value={f["Ages (e.g. 3–8)"]} onChange={set("Ages (e.g. 3–8)")} />
        <Field label="Duration (minutes)" value={f["Duration (minutes)"]} onChange={set("Duration (minutes)")} />
        <Field label="Lead time (days)" value={f["Lead time (days)"]} onChange={set("Lead time (days)")} />
        <Field label="Can match a theme?" value={f["Can match a theme?"]} onChange={set("Can match a theme?")} options={YES_NO} />
        <Field label="Extras and their prices" value={f["Extras and their prices"]} onChange={set("Extras and their prices")} wide />
        <Field label="Photo 1 link" value={f["Photo 1 link"]} onChange={set("Photo 1 link")} />
        <Field label="Photo 2 link" value={f["Photo 2 link"]} onChange={set("Photo 2 link")} />
        <Field label="Photo 3 link" value={f["Photo 3 link"]} onChange={set("Photo 3 link")} />
        <Field label="OK to show photos to parents?" value={f["OK to show photos to parents?"]} onChange={set("OK to show photos to parents?")} options={YES_NO} hint="Only with the pro's OK" />
        <Field label="Notes" value={f.Notes} onChange={set("Notes")} wide />
      </div>
      <Problems problems={problems} />
      <div className="chips">
        <button type="submit" className="primary" disabled={busy || pending}>
          {pkgId ? "Save price" : "Add price"}
        </button>
        <button type="button" className="linkish" onClick={() => { setF(initial); setProblems([]); setOpen(false); }}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Payout Zelle. Kept out of the rate-card download; a host sees it only for a Class A baker, after booking. */
function ZelleEditor({ sheetId, initial }: { sheetId: string; initial: string }) {
  const [z, setZ] = useState(initial);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  return (
    <form
      className="plan-widget stack"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          await setProZelle(sheetId, z);
          setSaved(true);
        });
      }}
    >
      <Field label="Zelle for payouts (email or phone)" value={z} onChange={(v) => { setSaved(false); setZ(v); }} hint="Hosts see it only for a Class A baker, on Pay your baker after booking." />
      {saved && <p className="ops-ok" role="status">Saved.</p>}
      <button type="submit" className="chip" disabled={pending}>
        Save Zelle
      </button>
    </form>
  );
}
