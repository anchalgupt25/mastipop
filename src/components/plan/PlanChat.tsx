"use client";
// The host intake chat (flow 02): Mia's messages, the widget for the current step, and a text box
// that's always open. Widgets save through code; typed messages go to Mia.
import { useEffect, useRef, useState, useTransition } from "react";
import {
  addInspirationPhoto,
  clearField,
  earlySave,
  loadPlan,
  pickVenue,
  removeInspirationPhoto,
  sendGateCode,
  sendMessage,
  startGate,
  submitAnswers,
  verifyGateCode,
  type AnswerInput,
  type PlanView,
} from "@/app/plan/actions";
import { COUNTRIES, intlNumber } from "@/intake/phone";
import { shrinkPhoto } from "@/components/media/shrinkPhoto";
import { PartyFlags, useReportFlags } from "./PartyFlags";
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
  useReportFlags(view?.flags);

  useEffect(() => {
    const params = Object.fromEntries(new URLSearchParams(window.location.search));
    start(async () => {
      setView(await loadPlan(params));
      // Drop ?new=1 from the address so a reload resumes this plan instead of starting another.
      if (params.new) {
        const url = new URL(window.location.href);
        url.searchParams.delete("new");
        window.history.replaceState(null, "", url);
      }
    });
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
      <PartyFlags flags={view.flags} />
      <ol className="plan-log" aria-live="polite" aria-label="Conversation with Mia">
        {view.messages.map((m, i) => (
          <li key={i} className={m.from === "mia" ? "bubble mia" : "bubble me"}>
            <span className="sr-only">{m.from === "mia" ? "Mia: " : "You: "}</span>
            {m.text}
          </li>
        ))}
        {pending && view?.step.id === "1b" && (
          <li className="bubble mia" role="status">
            Searching for venues near you. This takes about half a minute.
          </li>
        )}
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
          <Done reviewHours={view.reviewHours} />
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

/** Open the calendar wherever the date box is clicked, not only on its icon. Typing still works. */
function openDatePicker(e: React.MouseEvent<HTMLInputElement>) {
  try {
    e.currentTarget.showPicker?.();
  } catch {
    // Older browsers without showPicker keep their own behaviour.
  }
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
    case "cake":
      return <Cake busy={busy} save={save} skip={skip} />;
    case "activity_ideas":
      return <ActivityIdeas cards={view.activities} busy={busy} save={save} skip={skip} />;
    case "return_gifts":
      return <ReturnGifts busy={busy} save={save} skip={skip} />;
    case "glam":
      return <Glam busy={busy} save={save} skip={skip} baby={brief.occasion === "baby_shower"} />;
    case "inspiration":
      return <Inspiration key={step.area} area={step.area ?? "decor"} initial={view.photos} busy={busy} save={save} />;
    case "estimate":
      return <Estimate key={step.area} area={step.area ?? "decor"} estimate={view.estimate} busy={busy} save={save} />;
    case "existing_quotes":
      return <ExistingQuotes brief={brief} busy={busy} save={save} skip={skip} />;
    case "budget":
      return <Budget firmAlready={brief.budget_firm === true} busy={busy} save={save} skip={skip} />;
    case "top_priority":
      return <TopPriority busy={busy} save={save} skip={skip} />;
    case "text_me":
      return <TextMe busy={busy} save={save} />;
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
      <input id="party-date" type="date" min={minDate(minNoticeDays)} value={date} onChange={(e) => setDate(e.target.value)} onClick={openDatePicker} />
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
          <li key={`${v.source_url}#${v.name}`} className="venue">
            <p className="venue-name">{v.name}</p>
            <p className="venue-meta">{[v.area, v.indoor_outdoor && ({ indoor: "Indoor", outdoor: "Outdoor", both: "Indoor and outdoor" } as Record<string, string>)[v.indoor_outdoor]].filter(Boolean).join(" · ")}</p>
            {v.notes && <p className="venue-meta">{v.notes}</p>}
            <p className="venue-contact">
              {v.phone && <a href={`tel:${v.phone.replace(/[^\d+]/g, "")}`}>{v.phone}</a>}
              {v.booking_link && (
                <a href={v.booking_link} target="_blank" rel="noopener noreferrer">
                  Booking page
                </a>
              )}
              <a href={v.source_url} target="_blank" rel="noopener noreferrer" className={v.phone || v.booking_link ? "venue-source" : undefined}>
                {v.phone || v.booking_link ? "Source" : "Details and booking"}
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

const IMPORTANCE: [number, string][] = [
  [1, "1"],
  [2, "2"],
  [3, "3"],
  [4, "4"],
  [5, "5"],
];

/** Flow 10 step 6: MastiPop please, already sorted, or not needed; then how important (4–5 = must have). */
function Priorities({ busy, save }: Pick<WidgetProps, "busy" | "save">) {
  const [p, setP] = useState<Record<string, { wish: string; rating?: number }>>({});
  const options: [string, string][] = [
    ["want", "MastiPop please"],
    ["sorted", "Already sorted"],
    ["dont_want", "Don't need"],
  ];
  const chosen = Object.keys(p).length > 0;
  const unrated = Object.values(p).some((v) => v.wish === "want" && !v.rating);
  return (
    <div className="stack">
      {Object.entries(CATEGORY_LABELS).map(([cat, label]) => (
        <fieldset key={cat}>
          <legend>{label}</legend>
          <div className="chips">
            {options.map(([v, l]) => (
              <Chip key={v} pressed={p[cat]?.wish === v} onClick={() => setP({ ...p, [cat]: { wish: v, rating: v === "want" ? p[cat]?.rating : undefined } })}>
                {l}
              </Chip>
            ))}
          </div>
          {p[cat]?.wish === "want" && (
            <div className="importance">
              <span className="venue-meta" id={`imp-${cat}`}>
                How important? 1 is a small extra, 5 is a must.
              </span>
              <div className="chips" role="group" aria-labelledby={`imp-${cat}`}>
                {IMPORTANCE.map(([n, l]) => (
                  <Chip key={n} pressed={p[cat]?.rating === n} onClick={() => setP({ ...p, [cat]: { wish: "want", rating: n } })}>
                    <span aria-label={`${label} importance ${n} of 5`}>{l}</span>
                  </Chip>
                ))}
              </div>
            </div>
          )}
        </fieldset>
      ))}
      <button
        className="primary"
        type="button"
        disabled={busy || !chosen || unrated}
        onClick={() => {
          const value = Object.fromEntries(
            Object.entries(p).map(([k, v]) => [k, v.wish === "want" ? { wish: (v.rating ?? 3) >= 4 ? "must_have" : "nice_to_have", rating: v.rating } : { wish: v.wish }]),
          );
          const say = (w: string) => Object.entries(p).filter(([, v]) => v.wish === w).map(([k, v]) => `${CATEGORY_LABELS[k].toLowerCase()}${v.rating ? ` (${v.rating} of 5)` : ""}`);
          save(
            [{ field: "priorities", value }],
            [say("want").length ? `MastiPop please: ${say("want").join(", ")}.` : "", say("sorted").length ? `Already sorted: ${say("sorted").join(", ")}.` : "", say("dont_want").length ? `Don't need: ${say("dont_want").join(", ")}.` : ""]
              .filter(Boolean)
              .join(" "),
          );
        }}
      >
        Continue
      </button>
      {unrated && <p className="venue-meta">Please rate how important each one is.</p>}
    </div>
  );
}

const FIDELITY: [string, string][] = [
  ["exact", "Just as it is"],
  ["close", "Small changes are OK"],
];

/** Flow 10 steps 6e/6f: the family's own pictures, a note on each, and how closely to follow them. */
function Inspiration({ area, initial, busy, save }: { area: "decor" | "cake"; initial: { id: string }[] } & Pick<WidgetProps, "busy" | "save">) {
  const [photos, setPhotos] = useState(initial);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [fidelity, setFidelity] = useState<string | undefined>();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = photos.length >= 6;
  const what = area === "decor" ? "decor" : "cake";
  return (
    <div className="stack">
      {photos.length > 0 && (
        <ul className="insp-grid" aria-label={`Your ${what} pictures`}>
          {photos.map((ph, i) => (
            <li key={ph.id} className="insp-item">
              {/* eslint-disable-next-line @next/next/no-img-element -- private picture served by our own route */}
              <img src={`/plan/media/${ph.id}`} alt={`Your ${what} picture ${i + 1}`} />
              <label htmlFor={`note-${ph.id}`} className="sr-only">
                What do you love about picture {i + 1}?
              </label>
              <input id={`note-${ph.id}`} placeholder="What do you love about it? (optional)" maxLength={200} value={notes[ph.id] ?? ""} onChange={(e) => setNotes({ ...notes, [ph.id]: e.target.value })} />
              <button type="button" className="linkish" disabled={busy || uploading} onClick={async () => setPhotos(await removeInspirationPhoto(area, ph.id))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {!full && (
        <label className={`chip as-button upload${uploading ? " busy" : ""}`}>
          {uploading ? "Adding…" : photos.length ? "Add another picture" : "Add pictures"}
          <input
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            disabled={busy || uploading}
            onChange={async (e) => {
              const files = Array.from(e.target.files ?? []).slice(0, 6 - photos.length);
              e.target.value = "";
              if (!files.length) return;
              setUploading(true);
              setError(null);
              for (const f of files) {
                const fd = new FormData();
                fd.append("photo", await shrinkPhoto(f));
                const r = await addInspirationPhoto(area, fd);
                if (r.ok) setPhotos(r.photos);
                else setError(r.reason);
              }
              setUploading(false);
            }}
          />
        </label>
      )}
      {error && (
        <p className="plan-error" role="alert">
          {error}
        </p>
      )}
      {photos.length > 0 && (
        <fieldset>
          <legend>Would you like it just as it is in the picture, or are small changes OK if they look good in the design?</legend>
          <div className="chips">
            {FIDELITY.map(([v, l]) => (
              <Chip key={v} pressed={fidelity === v} onClick={() => setFidelity(v)}>
                {l}
              </Chip>
            ))}
          </div>
        </fieldset>
      )}
      {photos.length > 0 ? (
        <button
          className="primary"
          type="button"
          disabled={busy || uploading || !fidelity}
          onClick={() =>
            save(
              [{ field: `inspiration_${area}`, value: { photos: photos.map((ph) => ({ id: ph.id, ...(notes[ph.id]?.trim() ? { note: notes[ph.id].trim() } : {}) })), fidelity } }],
              `Here ${photos.length === 1 ? "is 1 picture" : `are ${photos.length} pictures`} for the ${what}. ${labelOf(FIDELITY, fidelity ?? "")}.`,
            )
          }
        >
          Continue
        </button>
      ) : (
        <button type="button" className="linkish" disabled={busy || uploading} onClick={() => save([{ field: `inspiration_${area}`, value: { photos: [] } }], "No pictures yet.")}>
          No pictures yet
        </button>
      )}
    </div>
  );
}

/** Flow 10 step 6g: quotes the family already has. Never shown to pros. */
function ExistingQuotes({ brief, busy, save, skip }: { brief: PlanView["brief"] } & Pick<WidgetProps, "busy" | "save" | "skip">) {
  const wanted = Object.entries(brief.priorities ?? {})
    .filter(([, v]) => v && ["must_have", "nice_to_have"].includes(v.wish))
    .map(([k]) => k);
  const areas = wanted.length ? wanted : Object.keys(CATEGORY_LABELS);
  const [yes, setYes] = useState(false);
  const [rows, setRows] = useState<{ area: string; dollars: string; includes: string }[]>([{ area: areas[0], dollars: "", includes: "" }]);
  if (!yes) {
    return (
      <div className="stack">
        <div className="chips">
          <Chip disabled={busy} onClick={() => setYes(true)}>
            Yes
          </Chip>
          <Chip disabled={busy} onClick={() => save([{ field: "existing_quotes", value: { has: false } }], "No quotes yet.")}>
            No
          </Chip>
        </div>
        <NotSure busy={busy} onClick={() => skip(["existing_quotes"])} />
      </div>
    );
  }
  const set = (i: number, patch: Partial<(typeof rows)[number]>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="stack">
      <p className="venue-meta">Only Mia and the MastiPop team see these. Pros never do.</p>
      {rows.map((r, i) => (
        <fieldset key={i} className="quote-row">
          <legend>Quote {i + 1}</legend>
          <label htmlFor={`q-area-${i}`}>For</label>
          <select id={`q-area-${i}`} value={r.area} onChange={(e) => set(i, { area: e.target.value })}>
            {areas.map((a) => (
              <option key={a} value={a}>
                {CATEGORY_LABELS[a]}
              </option>
            ))}
          </select>
          <label htmlFor={`q-amt-${i}`}>
            Amount <span className="opt">in dollars, optional</span>
          </label>
          <input id={`q-amt-${i}`} inputMode="numeric" value={r.dollars} onChange={(e) => set(i, { dollars: e.target.value.replace(/\D/g, "").slice(0, 6) })} />
          <label htmlFor={`q-inc-${i}`}>
            What it includes <span className="opt">optional</span>
          </label>
          <input id={`q-inc-${i}`} maxLength={300} value={r.includes} onChange={(e) => set(i, { includes: e.target.value })} />
        </fieldset>
      ))}
      {rows.length < 6 && (
        <button type="button" className="linkish" onClick={() => setRows([...rows, { area: areas[0], dollars: "", includes: "" }])}>
          Add another quote
        </button>
      )}
      <button
        className="primary"
        type="button"
        disabled={busy}
        onClick={() => {
          const quotes = rows.map((r) => ({ area: r.area, ...(Number(r.dollars) > 0 ? { cents: Number(r.dollars) * 100 } : {}), ...(r.includes.trim() ? { includes: r.includes.trim() } : {}) }));
          save(
            [{ field: "existing_quotes", value: { has: true, quotes } }],
            rows.map((r) => `${CATEGORY_LABELS[r.area]}${Number(r.dollars) > 0 ? ` $${Number(r.dollars).toLocaleString("en-US")}` : ""}${r.includes.trim() ? ` (${r.includes.trim()})` : ""}`).join("; ") + ".",
          );
        }}
      >
        Continue
      </button>
    </div>
  );
}

const CAKE_STYLES: [string, string][] = [
  ["theme", "Theme cake"],
  ["simple", "Simple cake"],
  ["cupcakes", "Cupcakes"],
];
const FLAVOURS: [string, string][] = [
  ["chocolate", "Chocolate"],
  ["vanilla", "Vanilla"],
  ["fruit", "Fruit"],
  ["other", "Something else"],
];
const DIETS: [string, string][] = [
  ["eggless", "Eggless"],
  ["nut_free", "Nut-free"],
  ["gluten_free", "Gluten-free"],
  ["jain", "Jain-friendly"],
  ["vegan", "Vegan"],
  ["less_sugar", "Less sugar"],
];
const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const labelOf = (pairs: [string, string][], v: string) => pairs.find(([k]) => k === v)?.[1] ?? v;

function Cake({ busy, save, skip }: Pick<WidgetProps, "busy" | "save" | "skip">) {
  const [style, setStyle] = useState<string | undefined>();
  const [flavours, setFlavours] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [diet, setDiet] = useState<string[]>([]);
  const go = () => {
    const value = { style, ...(flavours.length ? { flavours } : {}), ...(note.trim() ? { flavour_note: note.trim() } : {}), ...(diet.length ? { diet } : {}) };
    const words = [labelOf(CAKE_STYLES, style!), flavours.map((f) => labelOf(FLAVOURS, f).toLowerCase()).join(" or "), note.trim(), diet.map((d) => labelOf(DIETS, d).toLowerCase()).join(", ")];
    save([{ field: "cake", value }], `${words.filter(Boolean).join(", ")}.`);
  };
  return (
    <div className="stack">
      <fieldset>
        <legend>What kind of cake?</legend>
        <div className="chips">
          {CAKE_STYLES.map(([k, l]) => (
            <Chip key={k} pressed={style === k} onClick={() => setStyle(k)}>
              {l}
            </Chip>
          ))}
          <Chip disabled={busy} onClick={() => save([{ field: "cake", value: { style: "own" } }], "We'll get our own cake.")}>
            We&apos;ll get our own
          </Chip>
        </div>
      </fieldset>
      {style && (
        <>
          <fieldset>
            <legend>
              Flavour <span className="opt">pick any</span>
            </legend>
            <div className="chips">
              {FLAVOURS.map(([k, l]) => (
                <Chip key={k} pressed={flavours.includes(k)} onClick={() => setFlavours(toggle(flavours, k))}>
                  {l}
                </Chip>
              ))}
            </div>
          </fieldset>
          {flavours.includes("other") && (
            <>
              <label htmlFor="cake-flavour">Which flavour?</label>
              <input id="cake-flavour" value={note} maxLength={100} onChange={(e) => setNote(e.target.value)} placeholder="rasmalai, mango…" />
            </>
          )}
          <fieldset>
            <legend>
              Any diet needs? <span className="opt">optional</span>
            </legend>
            <div className="chips">
              {DIETS.map(([k, l]) => (
                <Chip key={k} pressed={diet.includes(k)} onClick={() => setDiet(toggle(diet, k))}>
                  {l}
                </Chip>
              ))}
            </div>
          </fieldset>
          <button className="primary" type="button" disabled={busy} onClick={go}>
            Continue
          </button>
        </>
      )}
      <NotSure busy={busy} onClick={() => skip(["cake"])} />
    </div>
  );
}

const RANKS = ["1st choice", "2nd choice", "3rd choice", "4th choice", "5th choice", "6th choice"];

function ActivityIdeas({ cards, busy, save, skip }: { cards: PlanView["activities"] } & Pick<WidgetProps, "busy" | "save" | "skip">) {
  type Pick_ = { name: string; source: "list" | "mia" | "host"; id?: string };
  const [ranked, setRanked] = useState<Pick_[]>([]);
  const [own, setOwn] = useState("");
  const [owned, setOwned] = useState<string[]>([]);
  const tap = (p: Pick_) =>
    setRanked((r) => (r.some((x) => x.name === p.name) ? r.filter((x) => x.name !== p.name) : r.length < 6 ? [...r, p] : r));
  const rankOf = (name: string) => ranked.findIndex((x) => x.name === name);
  // A parent's own idea must stay ranked, so it isn't missed when matching vendors.
  const unrankedOwn = owned.some((n) => rankOf(n) < 0);
  const addOwn = () => {
    const name = own.trim().slice(0, 80);
    if (!name || owned.includes(name) || owned.length >= 2) return;
    setOwned([...owned, name]);
    setRanked([...ranked, { name, source: "host" }]); // the parent's idea joins the ranking; tap cards to reorder
    setOwn("");
  };
  const all: { key: string; pick: Pick_; desc?: string; tag?: string }[] = [
    ...cards.map((c) => ({
      key: c.id ?? c.name,
      pick: { name: c.name, source: c.fit === "mia" ? ("mia" as const) : ("list" as const), ...(c.id ? { id: c.id } : {}) },
      desc: c.description,
      tag: c.fit === "mia" ? "Mia's idea, we'll check with our pros" : c.fit === "theme" ? "Fits your theme" : c.themeable ? "Can match your theme" : undefined,
    })),
    ...owned.map((name) => ({ key: `own:${name}`, pick: { name, source: "host" as const }, tag: "Your idea" })),
  ];
  return (
    <div className="stack">
      <p className="venue-meta" id="rank-help">
        We&apos;ll book one activity. Tap them in order of preference: we&apos;ll find a vendor who&apos;s free and can do your 1st choice, and if not, we&apos;ll go to the next. Tap again to undo.
      </p>
      <ul className="venue-list" aria-describedby="rank-help">
        {all.map(({ key, pick, desc, tag }) => {
          const r = rankOf(pick.name);
          return (
            <li key={key}>
              <button type="button" className="activity" aria-pressed={r >= 0} disabled={busy} onClick={() => tap(pick)}>
                <span className="activity-head">
                  <span className="venue-name">{pick.name}</span>
                  {r >= 0 && <span className="activity-rank">{RANKS[r]}</span>}
                </span>
                {desc && <span className="venue-meta">{desc}</span>}
                {tag && <span className="activity-tag">{tag}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <label htmlFor="own-activity">
        Have your own idea? <span className="opt">optional, it joins your ranking</span>
      </label>
      <div className="row">
        <input id="own-activity" value={own} maxLength={80} onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addOwn())} />
        <button type="button" className="chip" disabled={busy || !own.trim()} onClick={addOwn}>
          Add
        </button>
      </div>
      {unrankedOwn && (
        <p className="venue-meta" role="alert">
          Please rank your own idea too, so we don&apos;t miss it.
        </p>
      )}
      <button
        className="primary"
        type="button"
        disabled={busy || !ranked.length || unrankedOwn}
        onClick={() => save([{ field: "activities", value: { ranked } }], ranked.map((p, i) => `${i + 1}. ${p.name}`).join(", ") + ".")}
      >
        Continue
      </button>
      <NotSure busy={busy} onClick={() => skip(["activities"])} />
    </div>
  );
}

function ReturnGifts({ busy, save, skip }: Pick<WidgetProps, "busy" | "save" | "skip">) {
  const [style, setStyle] = useState<"theme" | "generic" | undefined>();
  const [perGift, setPerGift] = useState("");
  const cents = perGift ? Math.round(Number(perGift) * 100) : 0;
  const label = style === "theme" ? "Theme-based return gifts" : "Generic return gifts";
  return (
    <div className="stack">
      <div className="chips">
        <Chip pressed={style === "theme"} onClick={() => setStyle("theme")}>
          Theme-based
        </Chip>
        <Chip pressed={style === "generic"} onClick={() => setStyle("generic")}>
          Something generic
        </Chip>
        <Chip disabled={busy} onClick={() => save([{ field: "return_gifts", value: { style: "host_buys" } }], "I'll buy the return gifts.")}>
          I&apos;ll buy them
        </Chip>
      </div>
      {style && (
        <>
          <label htmlFor="per-gift">
            About how much per gift? <span className="opt">optional, in dollars</span>
          </label>
          <input id="per-gift" inputMode="decimal" value={perGift} onChange={(e) => setPerGift(e.target.value.replace(/[^\d.]/g, "").slice(0, 6))} />
          <button
            className="primary"
            type="button"
            disabled={busy}
            onClick={() => save([{ field: "return_gifts", value: { style, ...(cents > 0 ? { per_gift_budget_cents: cents } : {}) } }], `${label}${cents > 0 ? `, about $${perGift} each` : ""}.`)}
          >
            Continue
          </button>
        </>
      )}
      <NotSure busy={busy} onClick={() => skip(["return_gifts"])} />
    </div>
  );
}

const GLAM_FOR = [
  ["mom", "Mom"],
  ["family", "Family"],
  ["guests", "Guests"],
] as const;

/** Step 6d: party makeup or hair, done at the pro's place in their city before the party. */
function Glam({ busy, save, skip, baby }: Pick<WidgetProps, "busy" | "save" | "skip"> & { baby: boolean }) {
  const [yes, setYes] = useState(false);
  const [services, setServices] = useState<("makeup" | "hair")[]>([]);
  const [people, setPeople] = useState(1);
  const [who, setWho] = useState<("mom" | "family" | "guests")[]>(["mom"]);
  const flip = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  const what = services.length === 2 ? "Makeup and hair" : services[0] === "hair" ? "Hair" : "Makeup";
  const whoWords = who.map((w) => (w === "mom" && baby ? "the mom-to-be" : GLAM_FOR.find(([id]) => id === w)![1].toLowerCase())).join(", ");
  return (
    <div className="stack">
      <div className="chips">
        <Chip pressed={yes} onClick={() => setYes(true)}>
          Yes, please
        </Chip>
        <Chip disabled={busy} onClick={() => save([{ field: "glam", value: { wanted: false } }], "No makeup or hair, thanks.")}>
          No, thanks
        </Chip>
      </div>
      {yes && (
        <>
          <fieldset className="stack">
            <legend>What would you like?</legend>
            <div className="chips">
              <Chip pressed={services.includes("makeup")} onClick={() => setServices(flip(services, "makeup"))}>
                Makeup
              </Chip>
              <Chip pressed={services.includes("hair")} onClick={() => setServices(flip(services, "hair"))}>
                Hair
              </Chip>
            </div>
          </fieldset>
          <fieldset className="stack">
            <legend>Who is it for?</legend>
            <div className="chips">
              {GLAM_FOR.map(([id, label]) => (
                <Chip key={id} pressed={who.includes(id)} onClick={() => setWho(flip(who, id))}>
                  {id === "mom" && baby ? "Mom-to-be" : label}
                </Chip>
              ))}
            </div>
          </fieldset>
          <Counter id="glam-people" label="People" value={people} onChange={(n) => setPeople(Math.min(15, Math.max(1, n)))} />
          <p className="fine">Done at the pro&apos;s place in their city, before the party. You&apos;ll see the city in your package, and the address once you book.</p>
          <button
            className="primary"
            type="button"
            disabled={busy || !services.length || !who.length}
            onClick={() =>
              save([{ field: "glam", value: { wanted: true, services, people, for: who } }], `${what} for ${people} ${people === 1 ? "person" : "people"} (${whoWords}).`)
            }
          >
            Continue
          </button>
        </>
      )}
      <NotSure busy={busy} onClick={() => skip(["glam"])} />
    </div>
  );
}

/** Flow 10 step 7: firm or flexible first. A number is needed only when it's firm. */
function Budget({ firmAlready, busy, save, skip }: { firmAlready: boolean } & Pick<WidgetProps, "busy" | "save" | "skip">) {
  const [dollars, setDollars] = useState("");
  const [firm, setFirm] = useState<boolean | undefined>(firmAlready ? true : undefined);
  const cents = Math.round(Number(dollars) * 100);
  const amount = `$${Number(dollars).toLocaleString("en-US")}`;
  return (
    <div className="stack">
      <div className="chips">
        <Chip pressed={firm === true} onClick={() => setFirm(true)}>
          I have a firm number
        </Chip>
        <Chip pressed={firm === false} onClick={() => setFirm(false)}>
          I&apos;m flexible
        </Chip>
      </div>
      {firm !== undefined && (
        <>
          <label htmlFor="budget">
            {firm ? "What's the number?" : "A rough number helps, but no pressure"} <span className="opt">{firm ? "in dollars, not counting venue and food" : "optional, in dollars"}</span>
          </label>
          <input id="budget" inputMode="numeric" value={dollars} onChange={(e) => setDollars(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          <button
            className="primary"
            type="button"
            disabled={busy || (firm && !cents)}
            onClick={() =>
              firm
                ? save([{ field: "budget_firm", value: true }, { field: "budget_cents", value: cents }], `Up to ${amount}, and that's firm.`)
                : save(
                    cents ? [{ field: "budget_firm", value: false }, { field: "budget_cents", value: cents }] : [{ field: "budget_firm", value: false }],
                    cents ? `Around ${amount}, and I'm flexible.` : "I'm flexible.",
                  )
            }
          >
            Continue
          </button>
        </>
      )}
      <NotSure busy={busy} onClick={() => skip(["budget_firm", "budget_cents"])} />
    </div>
  );
}

const PRIORITY_LABELS: [string, string][] = [
  ["price", "Best price"],
  ["quality", "Top quality"],
  ["likeness", "Looking like my pictures"],
  ["wow", "A wow moment"],
];

/** Flow 10 step 7b: what matters most, and an optional second. */
const dollars = (c: number) => `$${(c / 100).toLocaleString("en-US")}`;

/**
 * Flow 10 step 6h (principal model): a rough estimate, from code, on the high side. Seems OK, or feels
 * high (then the middle price, or their own number). No pro, no pro's price.
 */
function Estimate({ area, estimate, busy, save }: { area: "decor" | "cake"; estimate: PlanView["estimate"] } & Pick<WidgetProps, "busy" | "save">) {
  const [high, setHigh] = useState(false);
  const [own, setOwn] = useState("");
  const field = `estimate_${area}`;
  const what = area === "decor" ? "decor" : "cake";
  if (!estimate) {
    return (
      <div className="stack">
        <p>I&apos;ll check prices for this with our pros and come back to you.</p>
        <button className="primary" type="button" disabled={busy} onClick={() => save([{ field, value: { answer: "none" } }], "Sounds good.")}>
          Sounds good
        </button>
      </div>
    );
  }
  const base = { estimate_cents: estimate.estimateCents, middle_cents: estimate.middleCents };
  const ownCents = Number(own) * 100;
  const ownOk = Number(own) >= 25 && ownCents <= estimate.estimateCents;
  return (
    <div className="stack">
      <p className="estimate-figure">
        About <strong>{dollars(estimate.estimateCents)}</strong>
        <span className="fine"> {area === "decor" ? "for the backdrop, a cake stand, a welcome board and a small arch" : "for a cake like this"}</span>
      </p>
      {!high ? (
        <div className="chips">
          <Chip onClick={() => save([{ field, value: { answer: "ok", ...base, agreed_cents: estimate.estimateCents } }], `${dollars(estimate.estimateCents)} seems OK for the ${what}.`)} disabled={busy}>
            Seems OK
          </Chip>
          <Chip onClick={() => setHigh(true)} disabled={busy}>
            Feels high
          </Chip>
        </div>
      ) : (
        <div className="stack">
          {estimate.middleCents < estimate.estimateCents ? (
            <>
              <p>No problem. Many families go for about {dollars(estimate.middleCents)}. Or tell me a number that feels right.</p>
              <div className="chips">
                <Chip onClick={() => save([{ field, value: { answer: "high", ...base, agreed_cents: estimate.middleCents } }], `About ${dollars(estimate.middleCents)} for the ${what}.`)} disabled={busy}>
                  {dollars(estimate.middleCents)} is fine
                </Chip>
              </div>
            </>
          ) : (
            <p>No problem. Tell me a number that feels right, and I&apos;ll only check with pros who can do it for that.</p>
          )}
          <label htmlFor={`own-${area}`}>Your number</label>
          <div className="row">
            <span aria-hidden="true">$</span>
            <input id={`own-${area}`} inputMode="numeric" value={own} onChange={(e) => setOwn(e.target.value.replace(/\D/g, "").slice(0, 5))} />
            <button className="primary" type="button" disabled={busy || !ownOk} onClick={() => save([{ field, value: { answer: "high", ...base, agreed_cents: ownCents } }], `About ${dollars(ownCents)} for the ${what}.`)}>
              Use this
            </button>
          </div>
          {own !== "" && !ownOk && <p className="fine">Between $25 and {dollars(estimate.estimateCents)}, please.</p>}
        </div>
      )}
    </div>
  );
}

function TopPriority({ busy, save, skip }: Pick<WidgetProps, "busy" | "save" | "skip">) {
  const [first, setFirst] = useState<string | undefined>();
  const [second, setSecond] = useState<string | undefined>();
  return (
    <div className="stack">
      <fieldset>
        <legend>Most important</legend>
        <div className="chips">
          {PRIORITY_LABELS.map(([v, l]) => (
            <Chip
              key={v}
              pressed={first === v}
              onClick={() => {
                setFirst(v);
                if (second === v) setSecond(undefined);
              }}
            >
              {l}
            </Chip>
          ))}
        </div>
      </fieldset>
      {first && (
        <fieldset>
          <legend>
            And next? <span className="opt">optional</span>
          </legend>
          <div className="chips">
            {PRIORITY_LABELS.filter(([v]) => v !== first).map(([v, l]) => (
              <Chip key={v} pressed={second === v} onClick={() => setSecond(second === v ? undefined : v)}>
                {l}
              </Chip>
            ))}
          </div>
        </fieldset>
      )}
      <button
        className="primary"
        type="button"
        disabled={busy || !first}
        onClick={() => save([{ field: "top_priority", value: { first, ...(second ? { second } : {}) } }], `${labelOf(PRIORITY_LABELS, first!)} matters most${second ? `, then ${labelOf(PRIORITY_LABELS, second).toLowerCase()}` : ""}.`)}
      >
        Continue
      </button>
      <NotSure busy={busy} onClick={() => skip(["top_priority"])} />
    </div>
  );
}

/** Flow 10 step 12b: a text when the package is ready. */
function TextMe({ busy, save }: Pick<WidgetProps, "busy" | "save">) {
  const [country, setCountry] = useState("+1");
  const [phone, setPhone] = useState("");
  const intl = intlNumber(country, phone);
  const badPhone = phone.trim() !== "" && !intl;
  return (
    <div className="stack">
      <label htmlFor="text-me-phone">Your mobile</label>
      <div className="row">
        <select aria-label="Country code" value={country} onChange={(e) => setCountry(e.target.value)}>
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
        <input id="text-me-phone" type="tel" autoComplete="tel" aria-invalid={badPhone} value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      {badPhone && (
        <p className="venue-meta" role="alert">
          That number looks too short or too long. Please check it.
        </p>
      )}
      <p className="venue-meta">Only about your party. Reply STOP any time.</p>
      <button className="primary" type="button" disabled={busy || !intl} onClick={() => save([{ field: "text_me", value: { wanted: true, phone: intl } }], "Please text me when it's ready.")}>
        Text me
      </button>
      <button type="button" className="linkish" disabled={busy} onClick={() => save([{ field: "text_me", value: { wanted: false } }], "Email is fine.")}>
        Email is fine
      </button>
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
  const [country, setCountry] = useState("+1");
  const [phone, setPhone] = useState("");
  const intl = intlNumber(country, phone);
  const badPhone = phone.trim() !== "" && !intl;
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
      <div className="row">
        <select aria-label="Country code" value={country} onChange={(e) => setCountry(e.target.value)}>
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
        <input id="partner-phone" type="tel" aria-invalid={badPhone} value={phone} placeholder={country === "other" ? "+44 7700 900123" : ""} onChange={(e) => setPhone(e.target.value)} />
      </div>
      {badPhone && (
        <p className="venue-meta" role="alert">
          {country === "other" ? "Please include the country code, like +44." : "That number looks too short or too long. Please check it."}
        </p>
      )}
      <p className="venue-meta">We only save it for now. MastiPop won&apos;t message them unless they say yes.</p>
      <button
        className="primary"
        type="button"
        disabled={busy || !name.trim() || badPhone}
        onClick={() => save([{ field: "people", value: { name: name.trim(), ...(intl ? { whatsapp: intl } : {}) } }], `${name.trim()} is deciding with me.`)}
      >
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
  ["priorities", "What we'll take care of"],
  ["inspiration_decor", "Decor pictures"],
  ["cake", "Cake"],
  ["inspiration_cake", "Cake pictures"],
  ["estimate_decor", "Decor price you're OK with"],
  ["estimate_cake", "Cake price you're OK with"],
  ["activities", "Activities, in order"],
  ["return_gifts", "Return gifts"],
  ["glam", "Makeup and hair"],
  ["existing_quotes", "Quotes you have"],
  ["budget_firm", "Budget is"],
  ["budget_cents", "Budget"],
  ["top_priority", "Matters most"],
  ["kids_ages", "Kids' ages"],
  ["what_kids_remember", "What they should remember"],
  ["details", "Details"],
  ["people", "Deciding with"],
  ["text_me", "Text when ready"],
];

function show(field: string, v: unknown): string {
  if (v === undefined) return "Not sure yet";
  if (field === "budget_cents") return `$${(Number(v) / 100).toLocaleString("en-US")}`;
  if (field === "budget_firm") return v ? "Firm" : "Flexible";
  if (field === "priorities")
    return Object.entries(v as Record<string, { wish: string; rating?: number }>)
      .map(([k, x]) => `${CATEGORY_LABELS[k]}: ${x.wish === "sorted" ? "already sorted" : x.wish === "dont_want" ? "don't need" : x.rating ? `MastiPop, ${x.rating} of 5` : x.wish.replace(/_/g, " ").replace("dont", "don't")}`)
      .join(", ");
  if (field === "inspiration_decor" || field === "inspiration_cake") {
    const i = v as { photos: unknown[]; fidelity?: string };
    return i.photos.length ? `${i.photos.length === 1 ? "1 picture" : `${i.photos.length} pictures`}, ${labelOf(FIDELITY, i.fidelity ?? "").toLowerCase()}` : "No pictures";
  }
  if (field === "estimate_decor" || field === "estimate_cake") {
    const e = v as { answer: string; agreed_cents?: number };
    return e.answer === "none" ? "We'll check with our pros" : `About $${(e.agreed_cents! / 100).toLocaleString("en-US")}`;
  }
  if (field === "existing_quotes") {
    const q = v as { has: boolean; quotes?: { area: string; cents?: number }[] };
    return q.has ? q.quotes!.map((x) => `${CATEGORY_LABELS[x.area]}${x.cents ? ` $${(x.cents / 100).toLocaleString("en-US")}` : ""}`).join(", ") : "None";
  }
  if (field === "top_priority") {
    const t = v as { first: string; second?: string };
    return [labelOf(PRIORITY_LABELS, t.first), t.second ? labelOf(PRIORITY_LABELS, t.second) : ""].filter(Boolean).join(", then ");
  }
  if (field === "text_me") return (v as { wanted: boolean; phone?: string }).wanted ? String((v as { phone: string }).phone) : "No, email is fine";
  if (field === "venue") return (v as { address: string }).address;
  if (field === "venue_pick") return (v as { name: string }).name;
  if (field === "child") {
    const c = v as { names: string[]; age_turning?: number };
    return `${c.names.join(" and ")}${c.age_turning ? `, turning ${c.age_turning}` : ""}`;
  }
  if (field === "ideas") return (v as { text: string }).text;
  if (field === "cake") {
    const c = v as { style: string; flavours?: string[]; flavour_note?: string; diet?: string[] };
    if (c.style === "own") return "We'll get our own";
    return [labelOf(CAKE_STYLES, c.style), c.flavours?.map((f) => (f === "other" ? c.flavour_note ?? "other" : labelOf(FLAVOURS, f).toLowerCase())).join(" or "), c.diet?.map((d) => labelOf(DIETS, d).toLowerCase()).join(", ")]
      .filter(Boolean)
      .join(", ");
  }
  if (field === "activities") return (v as { ranked: { name: string }[] }).ranked.map((r, i) => `${i + 1}. ${r.name}`).join(", ");
  if (field === "return_gifts") return String((v as { style: string }).style).replace("host_buys", "I'll buy them").replace("theme", "theme-based");
  if (field === "glam") {
    const g = v as { wanted: boolean; services?: string[]; people?: number; for?: string[] };
    if (!g.wanted) return "Not needed";
    return `${g.services!.map((s) => (s === "makeup" ? "Makeup" : "Hair")).join(" and ")} for ${g.people} (${g.for!.join(", ")}), at the pro's place`;
  }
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
        Looks right. Send it to Mia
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
      {view.devCode && <p className="venue-meta">Test build only, no email sent. Your code is {view.devCode}.</p>}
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

function Done({ reviewHours }: { reviewHours: number | null }) {
  return (
    <div className="done-card stack" role="status">
      <h2>{reviewHours ? "Your package is on its way" : "Your package is ready"}</h2>
      {reviewHours ? (
        <p>Mia is sharing your pictures and wishes with our pros and checking what they can do and what it costs. We&apos;ll email your package within {reviewHours} hours.</p>
      ) : (
        <p>One package for your party, built from real price lists from our pros. You can change anything you like.</p>
      )}
      <a className={reviewHours ? "linkish" : "primary as-button"} href="/plan/package">
        {reviewHours ? "Where's my package?" : "See my package"}
      </a>
      <p>
        <a className="linkish" href="/plan?new=1">
          Plan another party
        </a>
      </p>
    </div>
  );
}
