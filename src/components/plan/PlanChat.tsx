"use client";
// The host intake chat (flow 02): Mia's messages, the widget for the current step, and a text box
// that's always open. Widgets save through code; typed messages go to Mia.
import { useEffect, useRef, useState, useTransition } from "react";
import {
  clearField,
  earlySave,
  loadPlan,
  pickVenue,
  sendGateCode,
  sendMessage,
  startGate,
  submitAnswers,
  verifyGateCode,
  type AnswerInput,
  type PlanView,
} from "@/app/plan/actions";
import type { FoundVenue } from "@/intake/venues";

const CATEGORY_LABELS: Record<string, string> = {
  decor: "Decor",
  cake: "Cake",
  activities: "Activities",
  photography: "Photography",
  return_gifts: "Return gifts",
  rentals: "Rentals",
};

export function PlanChat({ minNoticeDays, codeTtlMinutes }: { minNoticeDays: number; codeTtlMinutes: number }) {
  const [view, setView] = useState<PlanView | null>(null);
  const [pending, start] = useTransition();
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const params = Object.fromEntries(new URLSearchParams(window.location.search));
    start(async () => setView(await loadPlan(params)));
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [view?.messages.length, view?.step.id]);

  const run = (fn: () => Promise<PlanView>) => start(async () => setView(await fn()));
  const save = (answers: AnswerInput[], label: string) => run(() => submitAnswers(answers, label));
  const skip = (fields: string[], label = "Not sure yet.") => save(fields.map((f) => ({ field: f, skip: true })), label);

  if (!view) {
    return (
      <p className="plan-loading" role="status">
        Opening your chat with Mia…
      </p>
    );
  }

  const step = view.step;
  const typingAllowed = view.gate === "none" && step.id !== "13";

  return (
    <div className="plan">
      <ol className="plan-log" aria-live="polite" aria-label="Conversation with Mia">
        {view.messages.map((m, i) => (
          <li key={i} className={m.from === "mia" ? "bubble mia" : "bubble me"}>
            <span className="sr-only">{m.from === "mia" ? "Mia: " : "You: "}</span>
            {m.text}
          </li>
        ))}
        {pending && (
          <li className="bubble mia typing" aria-label="Mia is typing">
            <i />
            <i />
            <i />
          </li>
        )}
      </ol>
      <div ref={endRef} />

      {view.error && (
        <p className="plan-error" role="alert">
          {view.error}
        </p>
      )}

      <section className="plan-widget" aria-label="Your answer">
        {view.gate === "done" ? (
          <Done />
        ) : view.gate === "email" || view.gate === "code" ? (
          <Gate view={view} busy={pending} run={run} codeTtlMinutes={codeTtlMinutes} />
        ) : (
          <StepWidget view={view} busy={pending} save={save} skip={skip} run={run} minNoticeDays={minNoticeDays} />
        )}
      </section>

      {typingAllowed && (
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            const t = text.trim();
            if (!t || pending) return;
            setText("");
            run(() => sendMessage(t));
          }}
        >
          <label htmlFor="plan-text" className="sr-only">
            Message Mia
          </label>
          <input id="plan-text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Or type anything to Mia…" autoComplete="off" maxLength={1000} />
          <button type="submit" disabled={pending || !text.trim()}>
            Send
          </button>
        </form>
      )}
    </div>
  );
}

type Run = (fn: () => Promise<PlanView>) => void;

interface WidgetProps {
  view: PlanView;
  busy: boolean;
  save: (answers: AnswerInput[], label: string) => void;
  skip: (fields: string[], label?: string) => void;
  run: Run;
  minNoticeDays: number;
}

function Chip({ children, onClick, pressed, disabled }: { children: React.ReactNode; onClick: () => void; pressed?: boolean; disabled?: boolean }) {
  return (
    <button type="button" className="chip" aria-pressed={pressed} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

function NotSure({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  return (
    <button type="button" className="linkish" onClick={onClick} disabled={busy}>
      Not sure yet
    </button>
  );
}

function minDate(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function StepWidget({ view, busy, save, skip, run, minNoticeDays }: WidgetProps) {
  const { step, brief } = view;
  switch (step.widget) {
    case "venue_status_chips":
      return (
        <div className="chips">
          <Chip disabled={busy} onClick={() => save([{ field: "venue_status", value: "booked" }], "Yes, it's booked.")}>
            Yes, it&apos;s booked
          </Chip>
          <Chip disabled={busy} onClick={() => save([{ field: "venue_status", value: "pending" }], "Not yet.")}>
            Not yet
          </Chip>
        </div>
      );
    case "venue_address":
      return <VenueAddress busy={busy} save={save} />;
    case "venue_search_form":
    case "occasion_date_time":
      return <PartyBasics withZip={step.widget === "venue_search_form"} brief={brief} busy={busy} save={save} skip={skip} minNoticeDays={minNoticeDays} />;
    case "venue_cards":
      return <VenueCards venues={view.venues} busy={busy} run={run} skip={skip} />;
    case "early_save":
      return <EarlySave busy={busy} run={run} />;
    case "guest_counters":
      return <Guests busy={busy} save={save} skip={skip} />;
    case "theme_chips":
      return <ThemeChoice busy={busy} save={save} />;
    case "theme_ideas":
      return view.themes.length ? (
        <div className="chips" role="group" aria-label="Theme ideas">
          {view.themes.map((t) => (
            <Chip key={t.name} disabled={busy} onClick={() => save([{ field: "theme", value: t.name }, { field: "theme_source", value: "suggested" }], `Let's go with ${t.name}.`)}>
              {t.name}
              {t.recommended ? " · Mia's pick" : ""}
            </Chip>
          ))}
        </div>
      ) : (
        <ChildForm busy={busy} save={save} />
      );
    case "free_text":
      return (
        <div className="hint">
          <p>Type your answer below, in your own words.</p>
          <NotSure busy={busy} onClick={() => skip(step.fields as string[])} />
        </div>
      );
    case "priorities":
      return <Priorities busy={busy} save={save} />;
    case "return_gifts":
      return <ReturnGifts busy={busy} save={save} skip={skip} />;
    case "budget":
      return <Budget busy={busy} save={save} skip={skip} />;
    case "kids_ages":
      return <KidsAges busy={busy} save={save} skip={skip} />;
    case "details":
      return <Details busy={busy} save={save} />;
    case "people":
      return <People busy={busy} save={save} />;
    case "summary":
      return <Summary view={view} busy={busy} run={run} />;
    default:
      return null;
  }
}

function VenueAddress({ busy, save }: Pick<WidgetProps, "busy" | "save">) {
  const [address, setAddress] = useState("");
  const [io, setIo] = useState<"indoor" | "outdoor" | "both" | undefined>();
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (address.trim()) save([{ field: "venue", value: { address: address.trim(), ...(io ? { indoor_outdoor: io } : {}) } }], `It's at ${address.trim()}${io ? `, ${io}` : ""}.`);
      }}
    >
      <label htmlFor="venue-address">Venue address</label>
      <input id="venue-address" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" required />
      <fieldset>
        <legend>Indoor or outdoor?</legend>
        <div className="chips">
          {(["indoor", "outdoor", "both"] as const).map((v) => (
            <Chip key={v} pressed={io === v} onClick={() => setIo(v)}>
              {v[0].toUpperCase() + v.slice(1)}
            </Chip>
          ))}
        </div>
      </fieldset>
      <button className="primary" type="submit" disabled={busy || !address.trim()}>
        Save venue
      </button>
    </form>
  );
}

function PartyBasics({ withZip, brief, busy, save, skip, minNoticeDays }: { withZip: boolean; brief: PlanView["brief"] } & Pick<WidgetProps, "busy" | "save" | "skip" | "minNoticeDays">) {
  const [zip, setZip] = useState(brief.zip ?? "");
  const [occasion, setOccasion] = useState<string | undefined>(brief.occasion);
  const [date, setDate] = useState(brief.date ?? "");
  const [time, setTime] = useState<string | undefined>(brief.time_of_day);
  const [io, setIo] = useState<string | undefined>(brief.venue_prefs?.indoor_outdoor);
  const ready = (!withZip || /^\d{5}$/.test(zip)) && occasion && date && time;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        const answers: AnswerInput[] = [
          ...(withZip ? [{ field: "zip", value: zip }] : []),
          { field: "occasion", value: occasion },
          { field: "date", value: date },
          { field: "time_of_day", value: time },
          ...(withZip ? [{ field: "venue_prefs", value: io ? { indoor_outdoor: io } : {} }] : []),
        ];
        save(answers, `${occasion === "baby_shower" ? "A baby shower" : occasion === "birthday" ? "A birthday" : "A celebration"} on ${date}, ${time}${withZip ? `, near ${zip}${io ? `, ${io}` : ""}` : ""}.`);
      }}
    >
      {withZip && (
        <>
          <label htmlFor="zip">Your ZIP</label>
          <input id="zip" inputMode="numeric" maxLength={5} value={zip} onChange={(e) => setZip(e.target.value.replace(/\D/g, ""))} autoComplete="postal-code" />
        </>
      )}
      <fieldset>
        <legend>What are we celebrating?</legend>
        <div className="chips">
          {[
            ["birthday", "Birthday"],
            ["baby_shower", "Baby shower"],
            ["other", "Something else"],
          ].map(([v, l]) => (
            <Chip key={v} pressed={occasion === v} onClick={() => setOccasion(v)}>
              {l}
            </Chip>
          ))}
        </div>
      </fieldset>
      <label htmlFor="party-date">Party date</label>
      <input id="party-date" type="date" min={minDate(minNoticeDays)} value={date} onChange={(e) => setDate(e.target.value)} />
      <fieldset>
        <legend>Time of day</legend>
        <div className="chips">
          {["morning", "afternoon", "evening"].map((v) => (
            <Chip key={v} pressed={time === v} onClick={() => setTime(v)}>
              {v[0].toUpperCase() + v.slice(1)}
            </Chip>
          ))}
        </div>
      </fieldset>
      {withZip && (
        <fieldset>
          <legend>Indoor or outdoor?</legend>
          <div className="chips">
            {["indoor", "outdoor", "either"].map((v) => (
              <Chip key={v} pressed={io === v} onClick={() => setIo(v)}>
                {v === "either" ? "No preference" : v[0].toUpperCase() + v.slice(1)}
              </Chip>
            ))}
          </div>
        </fieldset>
      )}
      <button className="primary" type="submit" disabled={busy || !ready}>
        {withZip ? "Find venues" : "Continue"}
      </button>
      <NotSure busy={busy} onClick={() => skip(["occasion", "date", "time_of_day", ...(withZip ? ["zip", "venue_prefs"] : [])])} />
    </form>
  );
}

function VenueCards({ venues, busy, run, skip }: { venues: FoundVenue[]; busy: boolean; run: Run; skip: WidgetProps["skip"] }) {
  return (
    <div className="stack">
      <ul className="venue-list">
        {venues.map((v) => (
          <li key={v.source_url} className="venue">
            <p className="venue-name">{v.name}</p>
            <p className="venue-meta">{[v.area, v.indoor_outdoor].filter(Boolean).join(" · ")}</p>
            {v.notes && <p className="venue-meta">{v.notes}</p>}
            <p className="venue-contact">
              {v.phone && <a href={`tel:${v.phone.replace(/[^\d+]/g, "")}`}>{v.phone}</a>}
              {v.booking_link && (
                <a href={v.booking_link} target="_blank" rel="noopener noreferrer">
                  Booking page
                </a>
              )}
              <a href={v.source_url} target="_blank" rel="noopener noreferrer" className="venue-source">
                Source
              </a>
            </p>
            <div className="chips">
              <Chip disabled={busy} onClick={() => run(() => pickVenue(v, false))}>
                I&apos;m leaning towards this
              </Chip>
              <Chip disabled={busy} onClick={() => run(() => pickVenue(v, true))}>
                I booked this
              </Chip>
            </div>
          </li>
        ))}
      </ul>
      <p className="fine">Found online. Check details, prices and availability with the venue.</p>
      <button type="button" className="linkish" disabled={busy} onClick={() => skip(["venue_pick"], "None of these yet.")}>
        None of these yet
      </button>
    </div>
  );
}

function EarlySave({ busy, run }: { busy: boolean; run: Run }) {
  const [email, setEmail] = useState("");
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (email.trim()) run(() => earlySave(email.trim()));
      }}
    >
      <label htmlFor="early-email">Your email</label>
      <input id="early-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      <div className="chips">
        <button className="primary" type="submit" disabled={busy || !email.trim()}>
          Email me a link
        </button>
        <button type="button" className="linkish" disabled={busy} onClick={() => run(() => earlySave(null))}>
          Skip
        </button>
      </div>
    </form>
  );
}

function Counter({ id, label, value, onChange }: { id: string; label: string; value: number; onChange: (n: number) => void }) {
  return (
    <div className="counter">
      <span id={id}>{label}</span>
      <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} onClick={() => onChange(Math.max(0, value - 1))}>
        −
      </button>
      <output aria-labelledby={id}>{value}</output>
      <button type="button" aria-label={`More ${label.toLowerCase()}`} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}

function Guests({ busy, save, skip }: Pick<WidgetProps, "busy" | "save" | "skip">) {
  const [kids, setKids] = useState(15);
  const [adults, setAdults] = useState(20);
  return (
    <div className="stack">
      <Counter id="kids-label" label="Kids" value={kids} onChange={setKids} />
      <Counter id="adults-label" label="Adults" value={adults} onChange={setAdults} />
      <button className="primary" type="button" disabled={busy} onClick={() => save([{ field: "kids", value: kids }, { field: "adults", value: adults }], `About ${kids} kids and ${adults} adults.`)}>
        Continue
      </button>
      <NotSure busy={busy} onClick={() => skip(["kids", "adults"])} />
    </div>
  );
}

function ThemeChoice({ busy, save }: Pick<WidgetProps, "busy" | "save">) {
  const [theme, setTheme] = useState("");
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (theme.trim()) save([{ field: "theme", value: theme.trim() }, { field: "theme_source", value: "host" }], `The theme is ${theme.trim()}.`);
      }}
    >
      <label htmlFor="theme">I have a theme</label>
      <input id="theme" value={theme} onChange={(e) => setTheme(e.target.value)} placeholder="Jungle, trucks, Bluey…" maxLength={80} />
      <div className="chips">
        <button className="primary" type="submit" disabled={busy || !theme.trim()}>
          Use this theme
        </button>
        <Chip disabled={busy} onClick={() => save([{ field: "wants_theme_ideas", value: true }], "Give me ideas.")}>
          Give me ideas
        </Chip>
      </div>
    </form>
  );
}

function ChildForm({ busy, save }: Pick<WidgetProps, "busy" | "save">) {
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [gender, setGender] = useState<"boy" | "girl" | null>(null);
  const [loves, setLoves] = useState("");
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        const child = { names: [name.trim()], ...(age ? { age_turning: Number(age) } : {}), ...(gender ? { gender } : {}) };
        const lovesList = loves.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10);
        save([{ field: "child", value: child }, ...(lovesList.length ? [{ field: "loves", value: lovesList }] : [])], `${name.trim()}${age ? `, turning ${age}` : ""}${lovesList.length ? `, loves ${lovesList.join(", ")}` : ""}.`);
      }}
    >
      <label htmlFor="child-name">Birthday child&apos;s name</label>
      <input id="child-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      <label htmlFor="child-age">Age they&apos;re turning</label>
      <input id="child-age" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, "").slice(0, 2))} />
      <fieldset>
        <legend>
          Boy or girl? <span className="opt">optional</span>
        </legend>
        <div className="chips">
          <Chip pressed={gender === "boy"} onClick={() => setGender("boy")}>
            Boy
          </Chip>
          <Chip pressed={gender === "girl"} onClick={() => setGender("girl")}>
            Girl
          </Chip>
          <Chip pressed={gender === null} onClick={() => setGender(null)}>
            Skip
          </Chip>
        </div>
      </fieldset>
      <label htmlFor="child-loves">What are they into?</label>
      <input id="child-loves" value={loves} onChange={(e) => setLoves(e.target.value)} placeholder="dinosaurs, trucks" />
      <button className="primary" type="submit" disabled={busy || !name.trim()}>
        Show me themes
      </button>
    </form>
  );
}

function Priorities({ busy, save }: Pick<WidgetProps, "busy" | "save">) {
  const [p, setP] = useState<Record<string, string>>({});
  const options: [string, string][] = [
    ["must_have", "Must have"],
    ["nice_to_have", "Nice to have"],
    ["dont_want", "Not needed"],
  ];
  const chosen = Object.keys(p).length > 0;
  return (
    <div className="stack">
      {Object.entries(CATEGORY_LABELS).map(([cat, label]) => (
        <fieldset key={cat}>
          <legend>{label}</legend>
          <div className="chips">
            {options.map(([v, l]) => (
              <Chip key={v} pressed={p[cat] === v} onClick={() => setP({ ...p, [cat]: v })}>
                {l}
              </Chip>
            ))}
          </div>
        </fieldset>
      ))}
      <button
        className="primary"
        type="button"
        disabled={busy || !chosen}
        onClick={() => {
          const value = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, { wish: v }]));
          const say = (w: string) => Object.entries(p).filter(([, v]) => v === w).map(([k]) => CATEGORY_LABELS[k].toLowerCase());
          save([{ field: "priorities", value }], [say("must_have").length ? `Must have: ${say("must_have").join(", ")}.` : "", say("nice_to_have").length ? `Nice to have: ${say("nice_to_have").join(", ")}.` : "", say("dont_want").length ? `Not needed: ${say("dont_want").join(", ")}.` : ""].filter(Boolean).join(" "));
        }}
      >
        Continue
      </button>
    </div>
  );
}

function ReturnGifts({ busy, save, skip }: Pick<WidgetProps, "busy" | "save" | "skip">) {
  const [perGift, setPerGift] = useState("");
  const go = (style: string, label: string) => {
    const cents = perGift ? Math.round(Number(perGift) * 100) : undefined;
    save([{ field: "return_gifts", value: { style, ...(cents && cents > 0 ? { per_gift_budget_cents: cents } : {}) } }], `${label}${cents ? `, about $${perGift} each` : ""}.`);
  };
  return (
    <div className="stack">
      <label htmlFor="per-gift">
        About how much per gift? <span className="opt">optional, in dollars</span>
      </label>
      <input id="per-gift" inputMode="decimal" value={perGift} onChange={(e) => setPerGift(e.target.value.replace(/[^\d.]/g, "").slice(0, 6))} />
      <div className="chips">
        <Chip disabled={busy} onClick={() => go("theme", "Theme-based return gifts")}>
          Theme-based
        </Chip>
        <Chip disabled={busy} onClick={() => go("generic", "Generic return gifts")}>
          Something generic
        </Chip>
        <Chip disabled={busy} onClick={() => save([{ field: "return_gifts", value: { style: "host_buys" } }], "I'll buy the return gifts.")}>
          I&apos;ll buy them
        </Chip>
      </div>
      <NotSure busy={busy} onClick={() => skip(["return_gifts"])} />
    </div>
  );
}

function Budget({ busy, save, skip }: Pick<WidgetProps, "busy" | "save" | "skip">) {
  const [dollars, setDollars] = useState("");
  const [firm, setFirm] = useState<boolean | undefined>();
  const cents = Math.round(Number(dollars) * 100);
  return (
    <div className="stack">
      <label htmlFor="budget">
        Rough budget <span className="opt">in dollars, not counting venue and food</span>
      </label>
      <input id="budget" inputMode="numeric" value={dollars} onChange={(e) => setDollars(e.target.value.replace(/\D/g, "").slice(0, 6))} />
      <fieldset>
        <legend>Is that firm?</legend>
        <div className="chips">
          <Chip pressed={firm === true} onClick={() => setFirm(true)}>
            Firm
          </Chip>
          <Chip pressed={firm === false} onClick={() => setFirm(false)}>
            Flexible if it&apos;s worth it
          </Chip>
        </div>
      </fieldset>
      <button className="primary" type="button" disabled={busy || !cents || firm === undefined} onClick={() => save([{ field: "budget_cents", value: cents }, { field: "budget_firm", value: firm }], `Up to $${Number(dollars).toLocaleString("en-US")}, ${firm ? "firm" : "flexible"}.`)}>
        Continue
      </button>
      <NotSure busy={busy} onClick={() => skip(["budget_cents", "budget_firm"])} />
    </div>
  );
}

function KidsAges({ busy, save, skip }: Pick<WidgetProps, "busy" | "save" | "skip">) {
  const [ages, setAges] = useState<string[]>([]);
  const all = ["0-2", "3-5", "6-8", "8-10", "10+"];
  return (
    <div className="stack">
      <div className="chips" role="group" aria-label="Kids' ages">
        {all.map((a) => (
          <Chip key={a} pressed={ages.includes(a)} onClick={() => setAges(ages.includes(a) ? ages.filter((x) => x !== a) : [...ages, a])}>
            {a}
          </Chip>
        ))}
      </div>
      <button className="primary" type="button" disabled={busy || !ages.length} onClick={() => save([{ field: "kids_ages", value: ages }], `Kids aged ${ages.join(", ")}.`)}>
        Continue
      </button>
      <NotSure busy={busy} onClick={() => skip(["kids_ages"])} />
    </div>
  );
}

function Details({ busy, save }: Pick<WidgetProps, "busy" | "save">) {
  const [tags, setTags] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [caterer, setCaterer] = useState("");
  const options = ["Nut-free", "Eggless", "Jain-friendly", "Gluten-free", "No balloons"];
  return (
    <div className="stack">
      <div className="chips" role="group" aria-label="Allergies and no-gos">
        {options.map((o) => (
          <Chip key={o} pressed={tags.includes(o)} onClick={() => setTags(tags.includes(o) ? tags.filter((x) => x !== o) : [...tags, o])}>
            {o}
          </Chip>
        ))}
      </div>
      <label htmlFor="cultural">
        Cultural touches or anything else <span className="opt">optional</span>
      </label>
      <input id="cultural" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
      <label htmlFor="caterer">
        When does your caterer arrive? <span className="opt">optional</span>
      </label>
      <input id="caterer" value={caterer} onChange={(e) => setCaterer(e.target.value)} placeholder="around noon" maxLength={40} />
      <button
        className="primary"
        type="button"
        disabled={busy}
        onClick={() => {
          const allergens = tags.filter((t) => t !== "No balloons");
          const value = {
            ...(allergens.length ? { allergens } : {}),
            ...(tags.includes("No balloons") ? { no_gos: ["balloons"] } : {}),
            ...(notes.trim() ? { cultural_notes: notes.trim() } : {}),
            ...(caterer.trim() ? { caterer_time: caterer.trim() } : {}),
          };
          save([{ field: "details", value }], [tags.join(", "), notes.trim(), caterer.trim() ? `Caterer around ${caterer.trim()}` : ""].filter(Boolean).join(". ") || "Nothing else for now.");
        }}
      >
        Continue
      </button>
    </div>
  );
}

function People({ busy, save }: Pick<WidgetProps, "busy" | "save">) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  return (
    <div className="stack">
      <button type="button" className="chip" disabled={busy} onClick={() => save([{ field: "people", value: { just_me: true } }], "Just me.")}>
        Just me
      </button>
      <label htmlFor="partner-name">Someone else deciding</label>
      <input id="partner-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      <label htmlFor="partner-phone">
        Their WhatsApp <span className="opt">optional</span>
      </label>
      <input id="partner-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      <button className="primary" type="button" disabled={busy || !name.trim()} onClick={() => save([{ field: "people", value: { name: name.trim(), ...(phone.trim() ? { whatsapp: phone.trim() } : {}) } }], `${name.trim()} is deciding with me.`)}>
        Add them
      </button>
    </div>
  );
}

const SUMMARY_FIELDS: [string, string][] = [
  ["venue_status", "Venue"],
  ["venue", "Venue address"],
  ["venue_pick", "Venue you're leaning towards"],
  ["occasion", "Occasion"],
  ["date", "Date"],
  ["time_of_day", "Time of day"],
  ["kids", "Kids"],
  ["adults", "Adults"],
  ["child", "Birthday child"],
  ["theme", "Theme"],
  ["ideas", "Your ideas"],
  ["loves", "Loves"],
  ["priorities", "Priorities"],
  ["return_gifts", "Return gifts"],
  ["budget_cents", "Budget"],
  ["budget_firm", "Budget is"],
  ["kids_ages", "Kids' ages"],
  ["what_kids_remember", "What they should remember"],
  ["details", "Details"],
  ["people", "Deciding with"],
];

function show(field: string, v: unknown): string {
  if (v === undefined) return "Not sure yet";
  if (field === "budget_cents") return `Up to $${(Number(v) / 100).toLocaleString("en-US")}`;
  if (field === "budget_firm") return v ? "Firm" : "Flexible";
  if (field === "priorities")
    return Object.entries(v as Record<string, { wish: string }>)
      .map(([k, x]) => `${CATEGORY_LABELS[k]}: ${x.wish.replace(/_/g, " ").replace("dont", "don't")}`)
      .join(", ");
  if (field === "venue") return (v as { address: string }).address;
  if (field === "venue_pick") return (v as { name: string }).name;
  if (field === "child") {
    const c = v as { names: string[]; age_turning?: number };
    return `${c.names.join(" and ")}${c.age_turning ? `, turning ${c.age_turning}` : ""}`;
  }
  if (field === "ideas") return (v as { text: string }).text;
  if (field === "return_gifts") return String((v as { style: string }).style).replace("host_buys", "I'll buy them").replace("theme", "theme-based");
  if (field === "people") return (v as { just_me?: boolean; name?: string }).just_me ? "Just me" : String((v as { name: string }).name);
  if (field === "details") {
    const d = v as { allergens?: string[]; cultural_notes?: string; caterer_time?: string; no_gos?: string[] };
    return [d.allergens?.join(", "), d.no_gos?.length ? `no ${d.no_gos.join(", ")}` : "", d.cultural_notes, d.caterer_time ? `caterer ${d.caterer_time}` : ""].filter(Boolean).join("; ") || "None";
  }
  if (Array.isArray(v)) return v.join(", ");
  return String(v).replace(/_/g, " ");
}

function Summary({ view, busy, run }: { view: PlanView; busy: boolean; run: Run }) {
  const b = view.brief as Record<string, unknown>;
  return (
    <div className="stack">
      <dl className="summary">
        {SUMMARY_FIELDS.filter(([f]) => b[f] !== undefined || view.brief.skipped?.includes(f)).map(([f, label]) => (
          <div key={f} className="summary-row">
            <dt>{label}</dt>
            <dd>{show(f, b[f])}</dd>
            <button type="button" className="linkish" disabled={busy} onClick={() => run(() => clearField(f))} aria-label={`Change ${label}`}>
              Change
            </button>
          </div>
        ))}
      </dl>
      <button className="primary" type="button" disabled={busy} onClick={() => run(() => startGate())}>
        Confirm and see my package
      </button>
    </div>
  );
}

function Gate({ view, busy, run, codeTtlMinutes }: { view: PlanView; busy: boolean; run: Run; codeTtlMinutes: number }) {
  const [email, setEmail] = useState(view.gateEmail ?? "");
  const [code, setCode] = useState("");
  if (view.gate === "email") {
    return (
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => sendGateCode(email));
        }}
      >
        <label htmlFor="gate-email">Your email</label>
        <input id="gate-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        <button className="primary" type="submit" disabled={busy || !email.trim()}>
          Send me a code
        </button>
      </form>
    );
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => verifyGateCode(view.gateEmail ?? email, code));
      }}
    >
      <p>
        We sent a code to {view.gateEmail}. It expires in {codeTtlMinutes} minutes.
      </p>
      <label htmlFor="gate-code">Code</label>
      <input id="gate-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
      <button className="primary" type="submit" disabled={busy || code.length !== 6}>
        Verify and continue
      </button>
      <button type="button" className="linkish" disabled={busy} onClick={() => run(() => sendGateCode(view.gateEmail ?? email))}>
        Send a new code
      </button>
    </form>
  );
}

function Done() {
  return (
    <div className="done-card" role="status">
      <h2>Your package is being prepared</h2>
      <p>Mia is putting together one package from real vendor rate cards. We&apos;ll email you as soon as it&apos;s ready.</p>
    </div>
  );
}
