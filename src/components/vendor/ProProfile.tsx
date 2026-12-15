"use client";
// My profile (flow 05 "My profile"): the pro sees their whole profile and changes any part of it, any time.
// Once approved, a change waits for the team and clients keep seeing the approved version; the pro sees
// "Waiting for review" and can cancel it. Every value is checked by code on the server.
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { changeProfileAction, loadMyProfile, withdrawChangeAction, type ProfilePage, type VendorView } from "@/app/pro/actions";
import { EVENT_TYPES, SPECIALTIES } from "@/vendor/categories";
import { pricingFor } from "@/vendor/pricing";
import { describeAges } from "@/vendor/activity-ages";
import { AgesEditor, Chip, PhotoManager } from "./VendorChat";

const toCents = (s: string) => {
  const n = Number(String(s).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
};
const dollars = (c: number | null | undefined) => (c ? String(c / 100) : "");
const toInt = (s: string) => {
  const n = Number(s);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const MODE_WORDS: Record<ProfilePage["mode"], string> = {
  direct: "Changes save right away.",
  noted: "The team is reviewing your profile. Changes save right away, and the team sees what you changed.",
  review: "You're live. A change waits for a quick check from the team before clients see it. Until then, clients see your profile as it was.",
  locked: "Your profile can't be changed right now. Write to the team if something needs fixing.",
};

type Send = (change: Record<string, unknown>) => void;

export function ProProfile({ minPhotos }: { minPhotos: number }) {
  const [page, setPage] = useState<ProfilePage | null | undefined>(undefined);
  const [busy, start] = useTransition();
  useEffect(() => {
    start(async () => setPage(await loadMyProfile()));
  }, []);

  if (page === undefined)
    return (
      <main className="plan-main">
        <p className="plan-loading" role="status">
          Opening your profile…
        </p>
      </main>
    );
  if (page === null)
    return (
      <main className="plan-main stack">
        <h1 className="panel-title">My profile</h1>
        <p>There&apos;s no profile on this phone yet.</p>
        <Link href="/pro" className="primary">
          Start with Mia
        </Link>
        <Link href="/pro/signin" className="linkish">
          Sign in
        </Link>
      </main>
    );

  const send: Send = (change) =>
    start(async () => {
      const next = await changeProfileAction(change);
      setPage(next);
      // The reason shows at the top of the page; bring it into view.
      if (next?.error) window.scrollTo({ top: 0 });
    });
  // Photos use the chat's own actions; reload the page after them.
  const runView = (fn: () => Promise<VendorView>) =>
    start(async () => {
      const v = await fn();
      const next = await loadMyProfile();
      setPage(next && { ...next, error: v.error, notice: v.notice });
    });
  const cancel = (id: string) => start(async () => setPage(await withdrawChangeAction(id)));
  const v = page.view;
  const p = v.profile;
  const can = page.mode !== "locked";
  const waitingFor = (kind: string, target = "") => page.waiting.find((w) => w.kind === kind && w.target === target);
  const props = { page, busy, send, can, waitingFor, cancel };
  const saveWord = page.mode === "review" ? "Send for review" : "Save";

  return (
    <main className="plan-main stack profile-page">
      <h1 className="panel-title">My profile</h1>
      <p className="fine">{MODE_WORDS[page.mode]}</p>
      {page.notice && (
        <p className="fine" role="status">
          {page.notice}
        </p>
      )}
      {page.error && (
        <p className="plan-error" role="alert">
          {page.error}
        </p>
      )}

      {page.waiting.length > 0 && (
        <section className="plan-widget stack" aria-labelledby="waiting-title">
          <h2 id="waiting-title" className="panel-title">
            Waiting for review ({page.waiting.length})
          </h2>
          <ul className="stack">
            {page.waiting.map((w) => (
              <li key={w.id} className="pkg">
                <p className="pkg-name">{w.label}</p>
                <p>
                  <span className="badge draft">Waiting for review</span> {w.now}
                </p>
                <p className="fine">Clients see: {w.was}</p>
                <button type="button" className="linkish" disabled={busy} onClick={() => cancel(w.id)} aria-label={`Cancel this change: ${w.label}`}>
                  Cancel this change
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {page.decided.length > 0 && (
        <section className="plan-widget stack" aria-labelledby="decided-title">
          <h2 id="decided-title" className="panel-title">
            From the team
          </h2>
          <ul className="stack">
            {page.decided.map((d) => (
              <li key={d.id}>
                <span className={d.approved ? "badge ok" : "badge draft"}>{d.approved ? "Approved" : "Not approved"}</span> {d.label}
                {d.note && <span className="fine"> · {d.note}</span>} <span className="fine">· {d.atText}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Section title="Your details" id="about">
        <TextRow {...props} field="display_name" label="Name clients see" value={p.displayName} saveWord={saveWord} />
        <TextRow {...props} field="business_name" label="Business name" value={p.businessName} saveWord={saveWord} optional />
        <TextRow {...props} field="bio" label="About you" value={p.bio} saveWord={saveWord} long />
        <TextRow {...props} field="city" label="City you work from" value={p.city} saveWord={saveWord} />
      </Section>

      <Section title="Where and when" id="where">
        <Cities {...props} saveWord={saveWord} />
        <Travel {...props} saveWord={saveWord} />
        <Weekends {...props} saveWord={saveWord} />
      </Section>

      <Section title="Your work" id="work">
        {p.categories.map((c) => (
          <Specialties key={c.id} {...props} chip={c.id} label={c.label} saveWord={saveWord} />
        ))}
        <Events {...props} saveWord={saveWord} />
      </Section>

      {v.activityAges.length > 0 && (
        <Section title="Activity ages" id="ages">
          {v.activityAges.map((a) => (
            <Ages key={a.key} {...props} activity={a.key} label={a.label} ages={a.ages} saveWord={saveWord} />
          ))}
        </Section>
      )}

      {v.kidsSeating && (
        <Section title="Kids' tables and chairs" id="seating">
          <Seating {...props} saveWord={saveWord} />
        </Section>
      )}

      <Section title="Your prices" id="prices">
        <Prices {...props} saveWord={saveWord} />
      </Section>

      <Section title="Your photos" id="photos">
        {v.photosEditable ? (
          <PhotoManager view={v} busy={busy} run={runView} save={() => {}} minPhotos={minPhotos} manage />
        ) : (
          <p className="fine">{v.photos.length} photos.</p>
        )}
        {page.mode === "review" && <p className="fine">Removing a photo takes it off your profile right away.</p>}
      </Section>

      <Section title="Your pages" id="pages">
        <Links {...props} saveWord={saveWord} />
      </Section>

      <Section title="Account" id="account">
        <dl className="profile-dl">
          <dt>Mobile</dt>
          <dd>{p.phoneMasked ?? "Not added"}</dd>
          <dt>Email</dt>
          <dd>{p.email ?? "Not added"}</dd>
        </dl>
        <p className="fine">
          To change your mobile, email, legal name or Zelle, <Link href="/pro">write to the team</Link>. We check it&apos;s you first.
        </p>
      </Section>
    </main>
  );
}

type RowProps = {
  page: ProfilePage;
  busy: boolean;
  send: Send;
  can: boolean;
  saveWord: string;
  waitingFor: (kind: string, target?: string) => ProfilePage["waiting"][number] | undefined;
  cancel: (id: string) => void;
};

function Section({ title, id, children }: { title: string; id: string; children: React.ReactNode }) {
  return (
    <section className="plan-widget stack" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="panel-title">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** One thing on the profile: what clients see, a waiting change if any, and Change. */
function Item({ label, shown, waiting, can, busy, editing, setEditing, children }: { label: string; shown: React.ReactNode; waiting?: { now: string }; can: boolean; busy: boolean; editing: boolean; setEditing: (b: boolean) => void; children: React.ReactNode }) {
  return (
    <div className="profile-item stack">
      <div className="pkg-head">
        <p className="pkg-name">{label}</p>
        {can && !editing && (
          <button type="button" className="linkish" disabled={busy} onClick={() => setEditing(true)} aria-label={`Change ${label.toLowerCase()}`}>
            Change
          </button>
        )}
      </div>
      <div>{shown}</div>
      {waiting && (
        <p className="fine">
          <span className="badge draft">Waiting for review</span> {waiting.now}
        </p>
      )}
      {editing && (
        <div className="stack">
          {children}
          <button type="button" className="linkish" onClick={() => setEditing(false)}>
            Close
          </button>
        </div>
      )}
    </div>
  );
}

function TextRow({ field, label, value, long, optional, page, busy, send, can, saveWord, waitingFor }: RowProps & { field: string; label: string; value: string | null; long?: boolean; optional?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value ?? "");
  const id = `pf-${field}`;
  void page;
  return (
    <Item label={label} shown={value || <span className="fine">Not added</span>} waiting={waitingFor("field", field)} can={can} busy={busy} editing={editing} setEditing={setEditing}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      {long ? <textarea id={id} value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={400} /> : <input id={id} value={text} onChange={(e) => setText(e.target.value)} maxLength={120} />}
      <button
        type="button"
        className="primary"
        disabled={busy || (!optional && !text.trim())}
        onClick={() => {
          send({ kind: "field", field, value: optional && !text.trim() ? null : text.trim() });
          setEditing(false);
        }}
      >
        {saveWord}
      </button>
    </Item>
  );
}

function Cities({ page, busy, send, can, saveWord, waitingFor }: RowProps) {
  const now = page.view.profile.serviceArea?.cities ?? [];
  const [editing, setEditing] = useState(false);
  const [cities, setCities] = useState<string[]>(now);
  const toggle = (c: string) => setCities((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]));
  return (
    <Item label="Cities you travel to" shown={now.join(", ") || <span className="fine">Not added</span>} waiting={waitingFor("field", "service_area")} can={can} busy={busy} editing={editing} setEditing={setEditing}>
      <fieldset>
        <legend className="sr-only">Cities you travel to</legend>
        <div className="chips">
          {page.view.cities.map((c) => (
            <Chip key={c} pressed={cities.includes(c)} onClick={() => toggle(c)} disabled={busy}>
              {c}
            </Chip>
          ))}
        </div>
      </fieldset>
      <button
        type="button"
        className="primary"
        disabled={busy || !cities.length}
        onClick={() => {
          send({ kind: "field", field: "service_area", value: { cities } });
          setEditing(false);
        }}
      >
        {saveWord}
      </button>
    </Item>
  );
}

function Travel({ page, busy, send, can, saveWord, waitingFor }: RowProps) {
  const t = page.view.profile.travelFeeRule;
  const [editing, setEditing] = useState(false);
  const [mode, setMode] = useState<"free" | "outside">(t?.fee_outside_cents ? "outside" : "free");
  const [cities, setCities] = useState<string[]>(t?.free_cities ?? []);
  const [fee, setFee] = useState(dollars(t?.fee_outside_cents));
  const toggle = (c: string) => setCities((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]));
  const shown = !t ? "Not added" : t.fee_outside_cents ? `Free in ${(t.free_cities ?? []).join(", ")}, $${t.fee_outside_cents / 100} outside` : "No travel fee";
  return (
    <Item label="Travel fee" shown={shown} waiting={waitingFor("field", "travel_fee_rule")} can={can} busy={busy} editing={editing} setEditing={setEditing}>
      <div className="chips">
        <Chip pressed={mode === "free"} onClick={() => setMode("free")} disabled={busy}>
          No travel fee
        </Chip>
        <Chip pressed={mode === "outside"} onClick={() => setMode("outside")} disabled={busy}>
          Free in some cities, a fee outside
        </Chip>
      </div>
      {mode === "outside" && (
        <>
          <fieldset>
            <legend>Free inside</legend>
            <div className="chips">
              {page.view.cities.map((c) => (
                <Chip key={c} pressed={cities.includes(c)} onClick={() => toggle(c)} disabled={busy}>
                  {c}
                </Chip>
              ))}
            </div>
          </fieldset>
          <label htmlFor="pf-fee">Fee outside those ($)</label>
          <input id="pf-fee" value={fee} onChange={(e) => setFee(e.target.value)} inputMode="decimal" />
        </>
      )}
      <button
        type="button"
        className="primary"
        disabled={busy || (mode === "outside" && (!cities.length || toCents(fee) === null))}
        onClick={() => {
          send({ kind: "field", field: "travel_fee_rule", value: mode === "free" ? { fee_outside_cents: 0, note: "no travel fee" } : { free_cities: cities, fee_outside_cents: toCents(fee) } });
          setEditing(false);
        }}
      >
        {saveWord}
      </button>
    </Item>
  );
}

function Weekends({ page, busy, send, can, saveWord, waitingFor }: RowProps) {
  const w = page.view.profile.weekends;
  const [editing, setEditing] = useState(false);
  const [sat, setSat] = useState(w?.sat ?? true);
  const [sun, setSun] = useState(w?.sun ?? true);
  const shown = !w ? "Not added" : [w.sat && "Saturdays", w.sun && "Sundays"].filter(Boolean).join(" and ") || "No weekends";
  return (
    <Item label="Weekends" shown={shown} waiting={waitingFor("field", "weekends")} can={can} busy={busy} editing={editing} setEditing={setEditing}>
      <div className="chips">
        <Chip pressed={sat} onClick={() => setSat(!sat)} disabled={busy}>
          Saturdays
        </Chip>
        <Chip pressed={sun} onClick={() => setSun(!sun)} disabled={busy}>
          Sundays
        </Chip>
      </div>
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={() => {
          send({ kind: "field", field: "weekends", value: { sat, sun } });
          setEditing(false);
        }}
      >
        {saveWord}
      </button>
    </Item>
  );
}

function Specialties({ chip, label, page, busy, send, can, saveWord, waitingFor }: RowProps & { chip: string; label: string }) {
  const options = SPECIALTIES[chip] ?? [];
  const done = page.view.profile.specialties[chip] ?? [];
  const tried = page.wantToTry[chip] ?? [];
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<string[]>(done);
  const [want, setWant] = useState<string[]>(tried);
  const name = (id: string) => options.find((o) => o.id === id)?.label ?? id;
  const toggle = (id: string, set: (f: (x: string[]) => string[]) => void) => set((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  if (!options.length) return null;
  return (
    <Item
      label={label}
      shown={
        <>
          {done.map(name).join(", ") || <span className="fine">Not sure yet</span>}
          {tried.length > 0 && <p className="fine">Would love to try: {tried.map(name).join(", ")}</p>}
        </>
      }
      waiting={waitingFor("specialties", chip)}
      can={can}
      busy={busy}
      editing={editing}
      setEditing={setEditing}
    >
      <fieldset>
        <legend>What you&apos;ve done</legend>
        <div className="chips">
          {options.map((o) => (
            <Chip key={o.id} pressed={picked.includes(o.id)} onClick={() => toggle(o.id, setPicked)} disabled={busy}>
              {o.label}
            </Chip>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Would love to try</legend>
        <div className="chips">
          {options
            .filter((o) => !picked.includes(o.id))
            .map((o) => (
              <Chip key={o.id} pressed={want.includes(o.id)} onClick={() => toggle(o.id, setWant)} disabled={busy}>
                {o.label}
              </Chip>
            ))}
        </div>
      </fieldset>
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={() => {
          send({ kind: "specialties", chip, picked, wantToTry: want.filter((x) => !picked.includes(x)) });
          setEditing(false);
        }}
      >
        {saveWord}
      </button>
    </Item>
  );
}

function Events({ page, busy, send, can, saveWord, waitingFor }: RowProps) {
  const now = page.eventsDone;
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<string[]>(now);
  const name = (id: string) => EVENT_TYPES.find((e) => e.id === id)?.label ?? id;
  const toggle = (id: string) => setPicked((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  return (
    <Item label="Events you've done" shown={now.map(name).join(", ") || <span className="fine">None yet</span>} waiting={waitingFor("field", "events_done")} can={can} busy={busy} editing={editing} setEditing={setEditing}>
      <div className="chips">
        {EVENT_TYPES.map((e) => (
          <Chip key={e.id} pressed={picked.includes(e.id)} onClick={() => toggle(e.id)} disabled={busy}>
            {e.label}
          </Chip>
        ))}
      </div>
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={() => {
          send({ kind: "field", field: "events_done", value: [...picked, ...now.filter((x) => !EVENT_TYPES.some((e) => e.id === x))] });
          setEditing(false);
        }}
      >
        {saveWord}
      </button>
    </Item>
  );
}

function Ages({ activity, label, ages, busy, send, can, saveWord, waitingFor }: RowProps & { activity: string; label: string; ages: VendorView["activityAges"][number]["ages"] }) {
  const [editing, setEditing] = useState(false);
  return (
    <Item label={label} shown={ages ? describeAges(ages) : <span className="fine">Not given</span>} waiting={waitingFor("activity_ages", activity)} can={can} busy={busy} editing={editing} setEditing={setEditing}>
      <AgesEditor
        name={label}
        initial={ages}
        busy={busy}
        saveText={saveWord === "Save" ? `Save ages for ${label.toLowerCase()}` : `Send ages for ${label.toLowerCase()} for review`}
        onSave={(a) => {
          send({ kind: "activity_ages", activity, ages: a });
          setEditing(false);
        }}
      />
    </Item>
  );
}

function Seating({ page, busy, send, can, saveWord, waitingFor }: RowProps) {
  const s = page.view.kidsSeating!;
  const acts = page.view.packages.filter((k) => k.category === "activities");
  const [editing, setEditing] = useState(false);
  const [brings, setBrings] = useState<boolean>(s.brings);
  const [more, setMore] = useState<boolean | null>(s.costsMore);
  const [extras, setExtras] = useState<Record<string, string>>(Object.fromEntries(acts.map((k) => [k.id, dollars(k.seatingExtraCents)])));
  const missing = brings && more === true && acts.some((k) => toCents(extras[k.id] ?? "") === null);
  return (
    <Item label="If the venue has none" shown={s.words} waiting={waitingFor("kids_seating")} can={can} busy={busy} editing={editing} setEditing={setEditing}>
      <fieldset>
        <legend>If the venue doesn&apos;t have them, can you bring them?</legend>
        <div className="chips">
          <Chip pressed={brings} onClick={() => setBrings(true)} disabled={busy}>
            Yes
          </Chip>
          <Chip pressed={!brings} onClick={() => setBrings(false)} disabled={busy}>
            No
          </Chip>
        </div>
      </fieldset>
      {brings && (
        <fieldset>
          <legend>Does bringing them change your price?</legend>
          <div className="chips">
            <Chip pressed={more === false} onClick={() => setMore(false)} disabled={busy}>
              Same price
            </Chip>
            <Chip pressed={more === true} onClick={() => setMore(true)} disabled={busy}>
              Costs more
            </Chip>
          </div>
        </fieldset>
      )}
      {brings &&
        more === true &&
        acts.map((k) => (
          <label key={k.id}>
            Extra for {k.name} ($)
            <input value={extras[k.id] ?? ""} onChange={(e) => setExtras((x) => ({ ...x, [k.id]: e.target.value }))} inputMode="decimal" />
          </label>
        ))}
      <button
        type="button"
        className="primary"
        disabled={busy || (brings && more === null) || missing}
        onClick={() => {
          send({ kind: "kids_seating", brings, costsMore: brings ? more : null, extras: brings && more ? Object.fromEntries(acts.map((k) => [k.id, toCents(extras[k.id] ?? "")])) : {} });
          setEditing(false);
        }}
      >
        {saveWord}
      </button>
    </Item>
  );
}

type Pkg = VendorView["packages"][number];

function Prices({ page, busy, send, can, saveWord, waitingFor }: RowProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const pkgs = page.view.packages;
  const fresh = page.waiting.filter((w) => w.kind === "package" && w.target.startsWith("new:"));
  return (
    <div className="stack">
      <ul className="venue-list" aria-label="Your prices">
        {pkgs.map((k) => {
          const w = waitingFor("package", k.id);
          const gone = waitingFor("package_remove", k.id);
          return (
            <li key={k.id} className="pkg stack">
              <div className="pkg-head">
                <p className="pkg-name">{k.name}</p>
                {!k.confirmed && <span className="badge draft">Draft</span>}
              </div>
              <p className="pkg-price">{k.price}</p>
              {page.view.profile.categories.length > 1 && <p className="venue-meta">{k.categoryLabel}</p>}
              {k.includes && <p className="venue-meta">{k.includes}</p>}
              {w && (
                <p className="fine">
                  <span className="badge draft">Waiting for review</span> {w.now}
                </p>
              )}
              {gone && (
                <p className="fine">
                  <span className="badge draft">Waiting for review</span> Remove this price
                </p>
              )}
              {editing === k.id ? (
                <PriceForm view={page.view} pkg={k} busy={busy} saveWord={saveWord} onSave={(input) => { send({ kind: "package", input }); setEditing(null); }} onClose={() => setEditing(null)} />
              ) : asking === k.id ? (
                <div className="photo-confirm" role="group" aria-label={`Remove ${k.name}?`}>
                  <p>{page.mode === "review" ? "Ask the team to remove this price?" : "Remove this price?"}</p>
                  <button type="button" className="danger" disabled={busy} onClick={() => { setAsking(null); send({ kind: "package_remove", packageId: k.id }); }}>
                    Yes, remove
                  </button>
                  <button type="button" className="secondary" disabled={busy} onClick={() => setAsking(null)}>
                    Keep it
                  </button>
                </div>
              ) : (
                can && (
                  <div className="chips">
                    <button type="button" className="linkish" disabled={busy} onClick={() => setEditing(k.id)} aria-label={`Change ${k.name}`}>
                      Change
                    </button>
                    <button type="button" className="linkish" disabled={busy} onClick={() => setAsking(k.id)} aria-label={`Remove ${k.name}`}>
                      Remove
                    </button>
                  </div>
                )
              )}
            </li>
          );
        })}
        {fresh.map((w) => (
          <li key={w.id} className="pkg">
            <p className="pkg-name">{w.label}</p>
            <p className="fine">
              <span className="badge draft">Waiting for review</span> {w.now}
            </p>
          </li>
        ))}
      </ul>
      {can &&
        (editing === "new" ? (
          <PriceForm view={page.view} busy={busy} saveWord={saveWord} onSave={(input) => { send({ kind: "package", input }); setEditing(null); }} onClose={() => setEditing(null)} />
        ) : (
          <button type="button" className="secondary" disabled={busy} onClick={() => setEditing("new")}>
            Add a price
          </button>
        ))}
    </div>
  );
}

function PriceForm({ view, pkg, busy, saveWord, onSave, onClose }: { view: VendorView; pkg?: Pkg; busy: boolean; saveWord: string; onSave: (input: Record<string, unknown>) => void; onClose: () => void }) {
  const cats = view.profile.categories;
  const [area, setArea] = useState(pkg?.category ?? cats[0]?.id ?? "");
  const how = pricingFor(area);
  const [name, setName] = useState(pkg?.name ?? "");
  const [includes, setIncludes] = useState(pkg?.includes ?? "");
  const [rule, setRule] = useState<string>(pkg?.priceRule && (how.rules as readonly string[]).includes(pkg.priceRule) ? pkg.priceRule : how.rules[0]);
  const [price, setPrice] = useState(dollars(pkg ? (pkg.baseCents ?? pkg.rateCents) : null));
  const [cap, setCap] = useState(pkg?.capKids ? String(pkg.capKids) : "");
  const [extra, setExtra] = useState(dollars(pkg?.extraPerKidCents));
  const [minHours, setMinHours] = useState(pkg?.minHours ? String(pkg.minHours) : "");
  const [seat, setSeat] = useState(dollars(pkg?.seatingExtraCents));
  const showCap = rule === "tiered" || (rule === "flat" && how.kidsCap);
  const askSeat = area === "activities" && view.kidsSeating?.costsMore === true;
  const slug = pkg?.id ?? "new";
  const save = () => {
    const money = toCents(price);
    onSave({
      ...(pkg ? { packageId: pkg.id } : {}),
      category: area,
      name: name.trim(),
      includes: includes.trim() || null,
      priceRule: rule,
      ...(rule === "flat" || rule === "tiered" ? { baseCents: money } : { rateCents: money }),
      ...(showCap && cap ? { capKids: toInt(cap) } : {}),
      ...(rule === "tiered" ? { extraPerKidCents: toCents(extra) ?? (extra.trim() === "0" ? 0 : null) } : {}),
      ...(rule === "hourly" ? { minHours: Number(minHours) || null } : {}),
      ...(askSeat ? { seatingExtraCents: toCents(seat) } : {}),
    });
  };
  return (
    <fieldset className="stack">
      <legend>{pkg ? `Change ${pkg.name}` : `Add ${how.withArticle}`}</legend>
      {!pkg && cats.length > 1 && (
        <label>
          Which area
          <select value={area} onChange={(e) => { setArea(e.target.value); setRule(pricingFor(e.target.value).rules[0]); }}>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label htmlFor={`pf-name-${slug}`}>{how.nameLabel}</label>
      <input id={`pf-name-${slug}`} value={name} onChange={(e) => setName(e.target.value)} placeholder={how.namePlaceholder} />
      <label htmlFor={`pf-inc-${slug}`}>
        What&apos;s included <span className="opt">(optional)</span>
      </label>
      <input id={`pf-inc-${slug}`} value={includes} onChange={(e) => setIncludes(e.target.value)} placeholder={how.includesPlaceholder} />
      {how.rules.length > 1 && (
        <>
          <label htmlFor={`pf-rule-${slug}`}>How you charge</label>
          <select id={`pf-rule-${slug}`} value={rule} onChange={(e) => setRule(e.target.value)}>
            {how.rules.map((r) => (
              <option key={r} value={r}>
                {how.ruleLabels[r]}
              </option>
            ))}
          </select>
        </>
      )}
      <div className="grid2">
        <label>
          {rule === "tiered" ? "Price for the group ($)" : rule === "flat" ? "Price ($)" : `${how.ruleLabels[rule as keyof typeof how.ruleLabels] ?? "Price"} ($)`}
          <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" />
        </label>
        {showCap && (
          <label>
            Up to how many kids{rule === "flat" ? " (optional)" : ""}
            <input value={cap} onChange={(e) => setCap(e.target.value)} inputMode="numeric" />
          </label>
        )}
        {rule === "tiered" && (
          <label>
            Each extra kid ($)
            <input value={extra} onChange={(e) => setExtra(e.target.value)} inputMode="decimal" />
          </label>
        )}
        {askSeat && (
          <label>
            Extra when you bring kids&apos; tables and chairs ($)
            <input value={seat} onChange={(e) => setSeat(e.target.value)} inputMode="decimal" />
          </label>
        )}
        {rule === "hourly" && (
          <label>
            Minimum hours
            <input value={minHours} onChange={(e) => setMinHours(e.target.value)} inputMode="decimal" />
          </label>
        )}
      </div>
      <button type="button" className="primary" disabled={busy || !name.trim() || toCents(price) === null || (askSeat && toCents(seat) === null)} onClick={save}>
        {saveWord}
      </button>
      <button type="button" className="linkish" onClick={onClose}>
        Close
      </button>
    </fieldset>
  );
}

function Links({ page, busy, send, can, saveWord, waitingFor }: RowProps) {
  const [editing, setEditing] = useState(false);
  const [ig, setIg] = useState("");
  const [fb, setFb] = useState("");
  const [web, setWeb] = useState("");
  return (
    <Item
      label="Instagram, Facebook or website"
      shown={
        page.links.length ? (
          <ul>
            {page.links.map((l) => (
              <li key={l.url}>{l.url}</li>
            ))}
          </ul>
        ) : (
          <span className="fine">None added</span>
        )
      }
      waiting={waitingFor("links")}
      can={can}
      busy={busy}
      editing={editing}
      setEditing={setEditing}
    >
      <label htmlFor="pf-ig">Instagram</label>
      <input id="pf-ig" value={ig} onChange={(e) => setIg(e.target.value)} placeholder="@yourbusiness" />
      <label htmlFor="pf-fb">Facebook</label>
      <input id="pf-fb" value={fb} onChange={(e) => setFb(e.target.value)} placeholder="facebook.com/yourpage" />
      <label htmlFor="pf-web">Website</label>
      <input id="pf-web" value={web} onChange={(e) => setWeb(e.target.value)} placeholder="yourbusiness.com" />
      <button
        type="button"
        className="primary"
        disabled={busy || !(ig.trim() || fb.trim() || web.trim())}
        onClick={() => {
          send({ kind: "links", instagram: ig, facebook: fb, website: web });
          setEditing(false);
        }}
      >
        {saveWord === "Save" ? "Add" : saveWord}
      </button>
    </Item>
  );
}
