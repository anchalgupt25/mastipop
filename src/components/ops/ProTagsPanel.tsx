"use client";
// The founder's level and tags for a pro, one block per category they serve (decisions 2026-12-10).
// Level breaks ties when Mia picks pros; style and best-for tags match the party; price and working
// notes are for the founder. Hosts and pros never see any of this.
import { useEffect, useState, useTransition } from "react";
import { proServiceTags, setServiceLevel, setServiceTags, type ProServiceTags } from "@/app/ops/actions";
import { LEVEL_LABEL, TAG_TYPES, splitTag } from "@/ops/pro-tags";

const CATEGORY_LABEL: Record<string, string> = {
  decor: "Decor",
  activity: "Activities",
  photography: "Photos",
  cake: "Cake",
  return_gift: "Return gifts",
  rental: "Rentals",
  makeup: "Makeup",
  hair: "Hair",
};

export function ProTagsPanel({ vendorId }: { vendorId: string }) {
  const [rows, setRows] = useState<ProServiceTags[] | null | undefined>(undefined);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const load = () => start(async () => setRows(await proServiceTags(vendorId)));
  useEffect(load, [vendorId]);

  if (rows === undefined) return null;
  if (rows === null || rows.length === 0) return null;

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : (r.error ?? "That didn't work."));
      setRows(await proServiceTags(vendorId));
    });

  return (
    <section className="plan-widget stack" aria-labelledby="tags-title">
      <h2 id="tags-title" className="ops-title">
        Level and tags
      </h2>
      <p className="fine">Only you see these. Level breaks ties when Mia picks pros (Premium first, Trial last). Style and best-for tags match the party.</p>
      {error && (
        <p className="plan-error" role="alert">
          {error}
        </p>
      )}
      {rows.map((r) => (
        <ServiceTags key={r.id} row={r} busy={pending} onLevel={(l) => act(() => setServiceLevel(r.id, l))} onTags={(t) => act(() => setServiceTags(r.id, t))} />
      ))}
    </section>
  );
}

function ServiceTags({ row, busy, onLevel, onTags }: { row: ProServiceTags; busy: boolean; onLevel: (l: string | null) => void; onTags: (t: string[]) => void }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const has = (t: string) => row.tags.some((x) => x.toLowerCase() === t.toLowerCase());
  const toggle = (t: string) => onTags(has(t) ? row.tags.filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...row.tags, t]);
  const name = CATEGORY_LABEL[row.category] ?? row.category;
  return (
    <div className="ops-option stack" data-service={row.category}>
      <fieldset className="stack">
        <legend className="ops-option-name">{name}: level</legend>
        <div className="chips" role="radiogroup" aria-label={`${name} level`}>
          {Object.entries(LEVEL_LABEL).map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={row.level === id} className={`chip${row.level === id ? " on" : ""}`} disabled={busy} onClick={() => onLevel(row.level === id ? null : id)}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      {TAG_TYPES.map((type) => {
        const mine = row.tags.filter((t) => splitTag(t).type === type.id).map((t) => splitTag(t).word);
        const words = [...type.suggested, ...mine.filter((w) => !type.suggested.some((s) => s.toLowerCase() === w.toLowerCase()))];
        const inputId = `tag-${row.id}-${type.id}`;
        return (
          <fieldset key={type.id} className="stack">
            <legend className="fine">{type.label}</legend>
            <div className="chips">
              {words.map((w) => {
                const tag = `${type.id}:${w}`;
                return (
                  <button key={tag} type="button" aria-pressed={has(tag)} className={`chip${has(tag) ? " on" : ""}`} disabled={busy} onClick={() => toggle(tag)}>
                    {w}
                  </button>
                );
              })}
            </div>
            <form
              className="chips"
              onSubmit={(e) => {
                e.preventDefault();
                const w = (draft[type.id] ?? "").trim();
                if (!w || has(`${type.id}:${w}`)) return;
                onTags([...row.tags, `${type.id}:${w}`]);
                setDraft({ ...draft, [type.id]: "" });
              }}
            >
              <label className="sr-only" htmlFor={inputId}>
                Add your own {type.label.toLowerCase()} tag for {name}
              </label>
              <input id={inputId} className="ops-inline" value={draft[type.id] ?? ""} onChange={(e) => setDraft({ ...draft, [type.id]: e.target.value })} placeholder="Add your own" maxLength={40} />
              <button type="submit" className="chip" disabled={busy || !(draft[type.id] ?? "").trim()}>
                Add
              </button>
            </form>
          </fieldset>
        );
      })}
    </div>
  );
}
