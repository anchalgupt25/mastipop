"use client";
// The vendor onboarding chat (flow 05): Mia's messages, one small form for the current step, and a text
// box that's always open. Forms save through code; typed messages go to Mia. Commitments are buttons.
import { SpamHint } from "@/components/vendor/VendorSignIn";
import { shrinkPhoto } from "@/components/media/shrinkPhoto";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { STAGES, type Stage } from "@/vendor/stages";
import {
  agreeAction,
  confirmCategoriesAction,
  confirmPackageAction,
  confirmSpecialtiesAction,
  confirmTicksAction,
  loadVendor,
  markDone,
  removePackageAction,
  removePhotoAction,
  saveActivityAgesAction,
  setKidsSeatingAction,
  setSeatingExtraAction,
  saveAnswers,
  savePackageAction,
  saveProfileAction,
  savePhoneAction,
  saveWorkLinksAction,
  answerWorkAction,
  saveZelleAction,
  sendCode,
  sendVendorMessage,
  startOverAction,
  submitAction,
  replyToTeam,
  uploadDocument,
  uploadPhotos,
  uploadPriceList,
  uploadRateCard,
  verifyCode,
  type VendorView,
} from "@/app/pro/actions";
import { EVENT_TYPES, EXPERIENCE, MOTIVATIONS, SPECIALTIES, VENDOR_CHIPS } from "@/vendor/categories";
import { pricingFor } from "@/vendor/pricing";
import { AGE_STEPS, ageLabel, clampRange, describeAges, type ActivityAges } from "@/vendor/activity-ages";

type Run = (fn: () => Promise<VendorView>) => void;
type Save = (answers: { field: string; value: unknown }[], label: string) => void;
interface WidgetProps {
  view: VendorView;
  busy: boolean;
  run: Run;
  save: Save;
}

const toCents = (s: string) => {
  const n = Number(String(s).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
};
const toInt = (s: string) => {
  const n = Number(s);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export interface ProTerms {
  commissionPct: number;
  firstPayoutPct: number;
  finalPayoutPct: number;
  firstPayoutHours: number;
  /** Founding-pro offer while it's on (config founding_pros). */
  founding: { limit: number; months: number; pct: number } | null;
}

export function VendorChat({ codeTtlMinutes, minPhotos, terms }: { codeTtlMinutes: number; minPhotos: number; terms: ProTerms }) {
  const [view, setView] = useState<VendorView | null>(null);
  const [pending, start] = useTransition();
  const [text, setText] = useState("");
  const [panel, setPanel] = useState<"photos" | "ages" | "seating" | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    start(async () => setView(await loadVendor()));
  }, []);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [view?.messages.length, view?.step.id]);

  const run: Run = (fn) => start(async () => setView(await fn()));
  const save: Save = (answers, label) => run(() => saveAnswers(answers, label));

  if (!view) {
    return (
      <main className="plan-main">
        <p className="plan-loading" role="status">
          Opening your chat with Mia…
        </p>
      </main>
    );
  }

  const typing = !["11", "waitlisted"].includes(view.step.id);
  return (
    <>
      <div className="vmeter">
        <StageRibbon stage={view.stage} />
        {view.testTools && (
          <button
            type="button"
            className="linkish vstartover"
            disabled={pending}
            onClick={() => {
              if (window.confirm("Start a brand-new sign-up? This test profile is set aside and its phone and email can be used again.")) run(() => startOverAction());
            }}
          >
            Start over (test build)
          </button>
        )}
      </div>
      <main className="plan-main">
        {view.stage?.kind === "step" && <ProIntro terms={terms} />}
        <ol className="plan-log" aria-live="polite" aria-label="Conversation with Mia">
          {view.messages.map((m, i) =>
            m.from === "mia" ? (
              <li key={i} className="mia-line">
                <MiaAvatar />
                <div className="bubble mia">
                  <span className="sr-only">Mia: </span>
                  {m.text}
                </div>
              </li>
            ) : (
              <li key={i} className="bubble me">
                <span className="sr-only">You: </span>
                {m.text}
              </li>
            ),
          )}
          {pending && (
            <li className="mia-line" aria-label="Mia is typing">
              <MiaAvatar />
              <div className="bubble mia typing">
                <i />
                <i />
                <i />
              </div>
            </li>
          )}
        </ol>
        <div ref={endRef} />
        {view.notice && (
          <p className="fine" role="status">
            {view.notice}
          </p>
        )}
        {view.error && (
          <p className="plan-error" role="alert">
            {view.error}
          </p>
        )}
        {(() => {
          const canPhotos = view.photosEditable && view.step.widget !== "photos" && (view.photos.length > 0 || ["preview", "done"].includes(view.step.widget));
          const canAges = view.agesEditable && view.activityAges.length > 0 && view.step.widget !== "activity_ages";
          if (panel === "photos" && canPhotos)
            return (
              <section className="plan-widget">
                <PhotosPanel view={view} busy={pending} run={run} save={save} minPhotos={minPhotos} onClose={() => setPanel(null)} />
              </section>
            );
          const canSeating = view.seatingEditable && !!view.kidsSeating && view.step.widget !== "kids_seating";
          if (panel === "seating" && canSeating)
            return (
              <section className="plan-widget">
                <SeatingPanel view={view} busy={pending} run={run} save={save} onClose={() => setPanel(null)} />
              </section>
            );
          if (panel === "ages" && canAges)
            return (
              <section className="plan-widget">
                <AgesPanel view={view} busy={pending} run={run} save={save} onClose={() => setPanel(null)} />
              </section>
            );
          return (
            <>
              {view.profile.state !== "STARTED" && view.step.id === "11" && (
                <Link href="/pro/profile" className="linkish photos-open">
                  My profile: see or change anything
                </Link>
              )}
              {canPhotos && (
                <button type="button" className="linkish photos-open" aria-expanded={false} onClick={() => setPanel("photos")}>
                  Your photos ({view.photos.length}): remove or add
                </button>
              )}
              {canAges && (
                <button type="button" className="linkish photos-open" aria-expanded={false} onClick={() => setPanel("ages")}>
                  Activity ages ({view.activityAges.length}): see or change
                </button>
              )}
              {canSeating && (
                <button type="button" className="linkish photos-open" aria-expanded={false} onClick={() => setPanel("seating")}>
                  Kids&apos; tables and chairs: change
                </button>
              )}
              <section className="plan-widget" aria-label="Your answer">
                <StepWidget view={view} busy={pending} run={run} save={save} codeTtlMinutes={codeTtlMinutes} minPhotos={minPhotos} />
              </section>
            </>
          );
        })()}
        {typing && !panel && (
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              const t = text.trim();
              if (!t || pending) return;
              setText("");
              run(() => sendVendorMessage(t));
            }}
          >
            <label htmlFor="vendor-text" className="sr-only">
              Message Mia
            </label>
            <input id="vendor-text" value={text} onChange={(e) => setText(e.target.value)} placeholder={view.step.id === "0" ? "Or tell Mia about your work…" : "Or type anything to Mia…"} autoComplete="off" maxLength={1000} />
            <button type="submit" disabled={pending || !text.trim()}>
              Send
            </button>
          </form>
        )}
      </main>
    </>
  );
}

export function Chip({ children, onClick, pressed, disabled }: { children: React.ReactNode; onClick: () => void; pressed?: boolean; disabled?: boolean }) {
  return (
    <button type="button" className="chip" aria-pressed={pressed} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

function StepWidget(props: WidgetProps & { codeTtlMinutes: number; minPhotos: number }) {
  const { view, busy, run, save } = props;
  switch (view.step.widget) {
    case "experience":
      return <Experience {...props} />;
    case "early_email":
      return <EarlyEmail {...props} />;
    case "motivation":
      return <Motivation {...props} />;
    case "categories":
      return <Categories {...props} />;
    case "specialties":
      return <Specialties key={view.step.variant} {...props} />;
    case "activity_ages":
      return <ActivityAgesStep key={view.step.variant} {...props} />;
    case "kids_seating":
      return <KidsSeatingStep key={view.step.variant} {...props} />;
    case "events":
      return <Events {...props} />;
    case "social":
      return <SocialForm {...props} />;
    case "website":
      return <WebsiteForm {...props} />;
    case "ratecard":
      return <RateCardForm {...props} />;
    case "name":
      return <NameForm {...props} />;
    case "city":
      return <CityForm {...props} />;
    case "phone":
      return view.step.variant === "number_only" ? <PhoneNumberForm {...props} /> : <CodeForm {...props} channel="sms" />;
    case "email":
      return <CodeForm {...props} channel="email" />;
    case "zelle":
      return <ZelleForm {...props} />;
    case "profile":
      return <ProfileForm {...props} />;
    case "photos":
      return <Photos {...props} />;
    case "rate_card":
      return <RateCard key={view.step.variant} {...props} />;
    case "travel_fee":
      return <TravelFee {...props} />;
    case "area":
      return <Area {...props} />;
    case "legal_name":
      return (
        <OneField
          id="legal"
          label="Full legal name (private)"
          busy={busy}
          initial=""
          button="Save"
          onSave={(v) => save([{ field: "legal_name", value: v }], `My legal name is ${v}.`)}
          autoComplete="name"
        />
      );
    case "studio_address":
      return (
        <OneField
          id="studio"
          label="Your address (only shared after a booking)"
          busy={busy}
          initial=""
          button="Save"
          onSave={(v) => save([{ field: "studio_address", value: v }], "I've added my address.")}
          autoComplete="street-address"
        />
      );
    case "checkboxes":
      return <Ticks {...props} />;
    case "permit":
      return <Permit {...props} />;
    case "category_ask":
      return <CategoryAsk {...props} />;
    case "terms":
      return (
        <div className="stack">
          <ul className="terms">
            {view.terms.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <button type="button" className="primary" disabled={busy} onClick={() => run(agreeAction)}>
            I agree
          </button>
        </div>
      );
    case "preview":
      return <Preview {...props} />;
    case "done":
    case "waitlisted":
      return (
        <div className="stack">
          <div className="done-card">
            <h2>{view.step.widget === "waitlisted" ? "Saved" : view.step.variant === "needs_info" ? "A question from the MastiPop team" : view.step.variant === "approved" ? "You're live" : view.step.variant === "declined" ? "Thank you for applying" : "Thanks, you're all set for now"}</h2>
            <p>{view.step.question}</p>
          </div>
          {view.inbox && (view.inbox.thread.length > 0 || view.step.variant === "needs_info") && <TeamInbox {...props} />}
        </div>
      );
  }
}

/** Step 0, the opening tap: how long they've been doing parties. Typing about their work is welcome too. */
function Experience({ busy, save }: WidgetProps) {
  return (
    <div className="chips">
      {EXPERIENCE.map((e) => (
        <Chip key={e.id} onClick={() => save([{ field: "experience", value: e.id }], e.id === "starting" ? "I'm just getting started." : `${e.label}.`)} disabled={busy}>
          {e.label}
        </Chip>
      ))}
    </div>
  );
}

/** Step 0e: their email, saved unconfirmed (the code comes later). The same reply whether or not the
 *  email is already on a profile; the Sign in link is always there for anyone who has one. */
function EarlyEmail({ busy, save }: WidgetProps) {
  const [v, setV] = useState("");
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) save([{ field: "contact_email", value: v.trim() }], v.trim());
      }}
    >
      <label htmlFor="early-email">Email</label>
      <input id="early-email" type="email" value={v} onChange={(e) => setV(e.target.value)} inputMode="email" autoComplete="email" placeholder="you@example.com" />
      <button type="submit" className="primary" disabled={busy || !v.trim()}>
        Save my progress
      </button>
      <p className="fine">
        Already have a MastiPop profile? <Link href="/pro/signin">Sign in</Link>
      </p>
    </form>
  );
}

const listed = (labels: string[]) => (labels.length > 1 ? `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}` : (labels[0] ?? ""));

/** Step 0b: what would make MastiPop worth it for them. */
function Motivation({ busy, save }: WidgetProps) {
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <fieldset>
      <legend>Anything that matters to you. Something else? Just type it.</legend>
      <div className="chips">
        {MOTIVATIONS.map((m) => (
          <Chip key={m.id} pressed={picked.includes(m.id)} onClick={() => toggle(m.id)} disabled={busy}>
            {m.label}
          </Chip>
        ))}
      </div>
      <button
        type="button"
        className="primary"
        disabled={busy || !picked.length}
        onClick={() => save([{ field: "motivations", value: picked }], `${listed(MOTIVATIONS.filter((m) => picked.includes(m.id)).map((m) => m.label))}.`)}
      >
        Continue
      </button>
    </fieldset>
  );
}

/** Step 1: what they bring to a party. Kinds Mia picked from their story start ticked. */
function Categories({ view, busy, run }: WidgetProps) {
  const [picked, setPicked] = useState<string[]>(() => view.profile.categories.map((c) => c.id).filter((id) => VENDOR_CHIPS.some((c) => c.id === id)));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const extra = view.profile.categories.filter((c) => !VENDOR_CHIPS.some((x) => x.id === c.id)).map((c) => c.id);
  return (
    <fieldset>
      <legend>Every area you work in. You can change this later.</legend>
      <div className="chips">
        {VENDOR_CHIPS.map((c) => (
          <Chip key={c.id} pressed={picked.includes(c.id)} onClick={() => toggle(c.id)} disabled={busy}>
            {c.label}
          </Chip>
        ))}
      </div>
      <button
        type="button"
        className="primary"
        disabled={busy || !(picked.length + extra.length)}
        onClick={() =>
          run(() => confirmCategoriesAction([...picked, ...extra], `I work in ${listed(VENDOR_CHIPS.filter((c) => picked.includes(c.id)).map((c) => c.label.toLowerCase())) || "that"}.`))
        }
      >
        Continue
      </button>
    </fieldset>
  );
}

/** Step 1b, per area of expertise: what they've done, then (from the rest of the list) what they'd love to try. */
function Specialties({ view, busy, run }: WidgetProps) {
  const chip = view.step.variant ?? "";
  const options = SPECIALTIES[chip] ?? [];
  // What Mia heard in their story starts ticked; they add or untick, then Continue.
  const [done, setDone] = useState<string[]>(() => (view.profile.specialties[chip] ?? []).filter((x) => options.some((o) => o.id === x)));
  const [tryOut, setTryOut] = useState<string[]>([]);
  const flip = (set: typeof setDone, id: string) => set((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const rest = options.filter((o) => !done.includes(o.id));
  const names = (ids: string[]) => listed(options.filter((o) => ids.includes(o.id)).map((o) => o.label.toLowerCase()));
  const label = `I've done ${names(done)}.${tryOut.length ? ` I'd love to try ${names(tryOut)}.` : ""}`;
  return (
    <div className="stack">
      <fieldset>
        <legend>What you&apos;ve done</legend>
        <div className="chips">
          {options.map((o) => (
            <Chip
              key={o.id}
              pressed={done.includes(o.id)}
              onClick={() => {
                flip(setDone, o.id);
                setTryOut((t) => t.filter((x) => x !== o.id));
              }}
              disabled={busy}
            >
              {o.label}
            </Chip>
          ))}
        </div>
      </fieldset>
      {done.length > 0 && rest.length > 0 && (
        <fieldset>
          <legend>Anything you&apos;d love to try? (optional)</legend>
          <div className="chips">
            {rest.map((o) => (
              <Chip key={o.id} pressed={tryOut.includes(o.id)} onClick={() => flip(setTryOut, o.id)} disabled={busy}>
                {o.label}
              </Chip>
            ))}
          </div>
        </fieldset>
      )}
      <p className="fine">Something else? Just type it below.</p>
      <button type="button" className="primary" disabled={busy || !done.length} onClick={() => run(() => confirmSpecialtiesAction(chip, done, tryOut, label))}>
        Continue
      </button>
      <button type="button" className="linkish" disabled={busy} onClick={() => run(() => confirmSpecialtiesAction(chip, [], [], "I'm not sure yet."))}>
        Not sure yet
      </button>
    </div>
  );
}

/** One − / + stepper over the ages under 1 to 12+, 44 px targets, the value read out as it changes. */
function AgeStepper({ id, label, value, min, busy, onChange }: { id: string; label: string; value: number; min: number; busy: boolean; onChange: (n: number) => void }) {
  return (
    <div className="age-stepper" role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className="age-stepper-label">
        {label}
      </span>
      <button type="button" className="chip" aria-label={`${label}: younger`} disabled={busy || value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <output id={id} aria-live="polite" className="age-value">
        {ageLabel(value)}
      </output>
      <button type="button" className="chip" aria-label={`${label}: older`} disabled={busy || value >= AGE_STEPS.at(-1)!} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}

/** The ages for one activity: tap the youngest safe age, then the best range (it never starts below it). */
export function AgesEditor({ name, initial, busy, saveText, onSave }: { name: string; initial: ActivityAges | null | undefined; busy: boolean; saveText: string; onSave: (a: ActivityAges) => void }) {
  const [a, setA] = useState<ActivityAges | null>(initial ?? null);
  const pickSafe = (n: number) => setA((cur) => clampRange(cur ? { ...cur, safeMin: n } : { safeMin: n, bestMin: n, bestMax: Math.min(n + 4, AGE_STEPS.at(-1)!) }));
  const slug = name.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  return (
    <div className="stack">
      <fieldset>
        <legend>Youngest age it&apos;s safe for</legend>
        <div className="chips age-chips">
          {AGE_STEPS.map((n) => (
            <Chip key={n} pressed={a?.safeMin === n} onClick={() => pickSafe(n)} disabled={busy}>
              {ageLabel(n)}
            </Chip>
          ))}
        </div>
      </fieldset>
      {a && (
        <fieldset>
          <legend>Ages who enjoy it most</legend>
          <AgeStepper id={`${slug}-from`} label="From" value={a.bestMin} min={a.safeMin} busy={busy} onChange={(n) => setA(clampRange({ ...a, bestMin: n, bestMax: Math.max(a.bestMax, n) }))} />
          <AgeStepper id={`${slug}-to`} label="To" value={a.bestMax} min={a.bestMin} busy={busy} onChange={(n) => setA(clampRange({ ...a, bestMax: n }))} />
          <p className="fine">{describeAges(a)}</p>
        </fieldset>
      )}
      <button type="button" className="primary" disabled={busy || !a} onClick={() => a && onSave(a)}>
        {saveText}
      </button>
    </div>
  );
}

/** Step 1d, right after their activities: each one in turn. Skipping is fine; nothing waits on it. */
function ActivityAgesStep({ view, busy, run }: WidgetProps) {
  const key = view.step.variant ?? "";
  const all = view.activityAges;
  const i = all.findIndex((x) => x.key === key);
  const item = all[i];
  if (!item) return null;
  return (
    <div className="stack">
      <h3 className="panel-title">
        {item.label}
        {all.length > 1 && <span className="fine"> · activity {i + 1} of {all.length}</span>}
      </h3>
      <AgesEditor
        name={item.label}
        initial={item.ages}
        busy={busy}
        saveText="Save ages"
        onSave={(a) => run(() => saveActivityAgesAction(key, a, `${item.label}: ${describeAges(a).replace("Safe", "safe").replace(". Best", ", best")}`))}
      />
      <button type="button" className="linkish" disabled={busy} onClick={() => run(() => saveActivityAgesAction(key, null, `I'll add ages for ${item.label.toLowerCase()} later.`))}>
        Skip this one for now
      </button>
    </div>
  );
}

/** "Activity ages": see each activity's ages and change them, any time photos can change. */
function AgesPanel({ view, busy, run, onClose }: WidgetProps & { onClose: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <section className="stack" aria-labelledby="your-ages-title">
      <h2 id="your-ages-title" className="panel-title">
        Activity ages
      </h2>
      <p className="fine">Ages for every activity help us know what&apos;s right for a 2-year-old versus a 5-year-old.</p>
      <ul className="ages-list">
        {view.activityAges.map((x) => (
          <li key={x.key} className="pkg">
            <p className="pkg-name">{x.label}</p>
            {editing === x.key ? (
              <AgesEditor
                name={x.label}
                initial={x.ages}
                busy={busy}
                saveText={`Save ages for ${x.label.toLowerCase()}`}
                onSave={(a) => {
                  setEditing(null);
                  run(() => saveActivityAgesAction(x.key, a, "", true));
                }}
              />
            ) : (
              <>
                <p className="fine">{x.ages ? describeAges(x.ages) : "No ages yet"}</p>
                <button type="button" className="chip" disabled={busy} onClick={() => setEditing(x.key)} aria-label={`${x.ages ? "Change" : "Add"} ages for ${x.label}`}>
                  {x.ages ? "Change" : "Add ages"}
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className="chip" onClick={onClose}>
        Done with ages
      </button>
    </section>
  );
}

/** Step 1t: two taps at most. Yes or No, then (after a Yes) Same price or Costs more. */
function KidsSeatingStep({ view, busy, run }: WidgetProps) {
  if (view.step.variant === "cost")
    return (
      <div className="chips">
        <Chip onClick={() => run(() => setKidsSeatingAction({ brings: true, costsMore: false }, "Same price."))} disabled={busy}>
          Same price
        </Chip>
        <Chip onClick={() => run(() => setKidsSeatingAction({ brings: true, costsMore: true }, "It costs more."))} disabled={busy}>
          Costs more
        </Chip>
      </div>
    );
  return (
    <div className="chips">
      <Chip onClick={() => run(() => setKidsSeatingAction({ brings: true }, "Yes, I can bring them."))} disabled={busy}>
        Yes
      </Chip>
      <Chip onClick={() => run(() => setKidsSeatingAction({ brings: false }, "No, the venue needs to have them."))} disabled={busy}>
        No
      </Chip>
    </div>
  );
}

/** "Kids' tables and chairs": change the answer while prices can still change. */
function SeatingPanel({ view, busy, run, onClose }: WidgetProps & { onClose: () => void }) {
  const s = view.kidsSeating;
  const set = (brings: boolean, costsMore: boolean | null) => run(() => setKidsSeatingAction({ brings, costsMore }, "", true));
  return (
    <section className="stack" aria-labelledby="seating-title">
      <h2 id="seating-title" className="panel-title">
        Kids&apos; tables and chairs
      </h2>
      <p className="fine">{s?.words}</p>
      <fieldset>
        <legend>If the venue doesn&apos;t have them, can you bring them?</legend>
        <div className="chips">
          <Chip pressed={s?.brings === true} onClick={() => set(true, s?.brings ? s.costsMore : null)} disabled={busy}>
            Yes
          </Chip>
          <Chip pressed={s?.brings === false} onClick={() => set(false, null)} disabled={busy}>
            No
          </Chip>
        </div>
      </fieldset>
      {s?.brings && (
        <fieldset>
          <legend>Does bringing them change your price?</legend>
          <div className="chips">
            <Chip pressed={s.costsMore === false} onClick={() => set(true, false)} disabled={busy}>
              Same price
            </Chip>
            <Chip pressed={s.costsMore === true} onClick={() => set(true, true)} disabled={busy}>
              Costs more
            </Chip>
          </div>
        </fieldset>
      )}
      {s?.costsMore && <p className="fine">Add the extra on each activity price, then confirm it.</p>}
      <button type="button" className="chip" onClick={onClose}>
        Done
      </button>
    </section>
  );
}

/** On an activity price that still needs it: the extra when they bring kids' tables and chairs. */
function SeatingExtraField({ pkgId, name, busy, run }: { pkgId: string; name: string; busy: boolean; run: Run }) {
  const [v, setV] = useState("");
  return (
    <div className="stack">
      <label htmlFor={`seat-${pkgId}`}>Extra when you bring kids&apos; tables and chairs ($)</label>
      <input id={`seat-${pkgId}`} value={v} onChange={(e) => setV(e.target.value)} inputMode="decimal" />
      <button type="button" className="chip" disabled={busy || toCents(v) === null} onClick={() => run(() => setSeatingExtraAction(pkgId, toCents(v)!))} aria-label={`Save the extra for ${name}`}>
        Save extra
      </button>
    </div>
  );
}

/** Step 1c, once: the kinds of events they've done. */
function Events({ busy, save }: WidgetProps) {
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <fieldset>
      <legend>Pick all you&apos;ve done. Something else? Just type it.</legend>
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
        disabled={busy || !picked.length}
        onClick={() => save([{ field: "events_done", value: picked }], `I've done ${listed(EVENT_TYPES.filter((e) => picked.includes(e.id)).map((e) => e.label.replace(/, like .*/, "")))}.`)}
      >
        Continue
      </button>
    </fieldset>
  );
}

/** Step 2: Instagram and/or Facebook. One is needed, unless they have neither. */
function SocialForm({ busy, run }: WidgetProps) {
  const [ig, setIg] = useState("");
  const [fb, setFb] = useState("");
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveWorkLinksAction({ instagram: ig, facebook: fb }));
      }}
    >
      <label htmlFor="src-ig">Instagram handle</label>
      <input id="src-ig" value={ig} onChange={(e) => setIg(e.target.value)} placeholder="@yourbusiness" autoComplete="off" autoCapitalize="none" />
      <label htmlFor="src-fb">Facebook page</label>
      <input id="src-fb" value={fb} onChange={(e) => setFb(e.target.value)} placeholder="facebook.com/yourbusiness" autoComplete="off" autoCapitalize="none" />
      <p className="fine">One is enough. Add both if you have them.</p>
      <button type="submit" className="primary" disabled={busy || !(ig.trim() || fb.trim())}>
        Save
      </button>
      <button type="button" className="linkish" disabled={busy} onClick={() => run(() => answerWorkAction("no_social"))}>
        I don&apos;t have Instagram or Facebook
      </button>
    </form>
  );
}

/** Step 2w: their website, or none. */
function WebsiteForm({ busy, run }: WidgetProps) {
  const [site, setSite] = useState("");
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveWorkLinksAction({ website: site }));
      }}
    >
      <label htmlFor="src-site">Website</label>
      <input id="src-site" value={site} onChange={(e) => setSite(e.target.value)} placeholder="yourbusiness.com" inputMode="url" autoComplete="url" autoCapitalize="none" />
      <button type="submit" className="primary" disabled={busy || !site.trim()}>
        Save
      </button>
      <button type="button" className="linkish" disabled={busy} onClick={() => run(() => answerWorkAction("no_website"))}>
        No website
      </button>
    </form>
  );
}

/** Step 2r: upload a rate card, say the website has prices, or make one together. */
function RateCardForm({ view, busy, run }: WidgetProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="stack">
      <button type="button" className="primary" disabled={busy} onClick={() => fileRef.current?.click()}>
        Upload my rate card
      </button>
      <label htmlFor="ratecard-file" className="sr-only">
        Rate card photo or PDF
      </label>
      <input
        ref={fileRef}
        id="ratecard-file"
        type="file"
        accept="image/*,application/pdf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const fd = new FormData();
          fd.set("file", f);
          run(() => uploadRateCard(fd));
        }}
      />
      <div className="chips">
        {view.step.variant === "has_website" && (
          <Chip onClick={() => run(() => answerWorkAction("prices_on_website"))} disabled={busy}>
            My website has my prices
          </Chip>
        )}
        <Chip onClick={() => run(() => answerWorkAction("ratecard_together"))} disabled={busy}>
          Not yet, let&apos;s make one together
        </Chip>
      </div>
    </div>
  );
}

function OneField({ id, label, initial, button, busy, onSave, autoComplete, inputMode }: { id: string; label: string; initial: string; button: string; busy: boolean; onSave: (v: string) => void; autoComplete?: string; inputMode?: "numeric" | "email" | "tel" }) {
  const [v, setV] = useState(initial);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) onSave(v.trim());
      }}
    >
      <label htmlFor={id}>{label}</label>
      <input id={id} value={v} onChange={(e) => setV(e.target.value)} autoComplete={autoComplete} inputMode={inputMode} />
      <button type="submit" className="primary" disabled={busy || !v.trim()}>
        {button}
      </button>
    </form>
  );
}

function NameForm({ busy, save }: WidgetProps) {
  const [name, setName] = useState("");
  const [biz, setBiz] = useState("");
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const answers: { field: string; value: unknown }[] = [{ field: "contact_name", value: name.trim() }];
        if (biz.trim()) answers.push({ field: "business_name", value: biz.trim() });
        save(answers, biz.trim() ? `I'm ${name.trim()}, of ${biz.trim()}.` : `I'm ${name.trim()}.`);
      }}
    >
      <label htmlFor="v-name">Your name</label>
      <input id="v-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      <label htmlFor="v-biz">
        Business name <span className="opt">(if you have one)</span>
      </label>
      <input id="v-biz" value={biz} onChange={(e) => setBiz(e.target.value)} autoComplete="organization" />
      <button type="submit" className="primary" disabled={busy || !name.trim()}>
        Continue
      </button>
    </form>
  );
}

function CityForm({ busy, save }: WidgetProps) {
  const [city, setCity] = useState("");
  const [zip, setZip] = useState("");
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        save(
          [
            { field: "city", value: city.trim() },
            { field: "home_zip", value: zip.trim() },
          ],
          `I work from ${city.trim()}, ${zip.trim()}.`,
        );
      }}
    >
      <div className="grid2">
        <label>
          City
          <input value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" />
        </label>
        <label>
          Home ZIP
          <input value={zip} onChange={(e) => setZip(e.target.value)} inputMode="numeric" maxLength={5} autoComplete="postal-code" />
        </label>
      </div>
      <button type="submit" className="primary" disabled={busy || !city.trim() || !/^\d{5}$/.test(zip.trim())}>
        Continue
      </button>
    </form>
  );
}

/** Mia's face: three dots on marigold, as in the vendor prototype. Her name is read out with each message. */
function MiaAvatar() {
  return (
    <span className="mia-av" aria-hidden="true">
      <svg width="18" height="6" viewBox="0 0 26 8">
        <circle cx="4" cy="4" r="3.2" />
        <circle cx="13" cy="4" r="3.2" />
        <circle cx="22" cy="4" r="3.2" />
      </svg>
    </span>
  );
}

/** "Step 2 of 5 · Your best work" with five segments, always in view at the top while chatting. */
function StageRibbon({ stage }: { stage: Stage | null }) {
  if (!stage) return null;
  const done = stage.kind === "sent" ? stage.of : stage.n - 1;
  return (
    <div className="vsteps">
      <p>
        {stage.kind === "sent" ? (
          <>
            <strong>Profile sent</strong> · with the MastiPop team
          </>
        ) : (
          <>
            <strong>
              Step {stage.n} of {stage.of}
            </strong>{" "}
            · {stage.title}
          </>
        )}
      </p>
      <ol className="vsteps-bar" aria-hidden="true">
        {STAGES.map((s, i) => (
          <li key={s.title} className={i < done ? "done" : stage.kind === "step" && i === done ? "now" : undefined} />
        ))}
      </ol>
    </div>
  );
}

/** Up front, so sign-up doesn't feel endless: how it works, what MastiPop keeps, and the 5 short steps. */
function ProIntro({ terms }: { terms: ProTerms }) {
  return (
    <section className="pro-intro" aria-labelledby="pro-intro-title">
      <p className="pro-intro-kicker">How it works</p>
      <h2 id="pro-intro-title">How MastiPop works for pros</h2>
      <ol className="pro-intro-how">
        <li>
          <span className="pro-intro-num" aria-hidden="true">1</span>
          <div>
            <strong>Get party jobs near you</strong>
            <p>Fixed prices. Each offer shows the date, place and what you take home. Accept with a tap, or pass.</p>
          </div>
        </li>
        <li>
          <span className="pro-intro-num" aria-hidden="true">2</span>
          <div>
            <strong>Your own prices</strong>
            <p>Free to join, no lead fees. MastiPop keeps {terms.commissionPct}% for bringing you confirmed orders. MastiPop sets the price to the family.</p>
          </div>
        </li>
        <li>
          <span className="pro-intro-num" aria-hidden="true">3</span>
          <div>
            <strong>Get paid</strong>
            <p>
              Paid by Zelle: a {terms.firstPayoutPct}% deposit within {terms.firstPayoutHours} hours of booking, the rest on party day.
            </p>
          </div>
        </li>
      </ol>
      {terms.founding && (
        <p className="pro-intro-founding">
          <strong>Founding pros:</strong> the first {terms.founding.limit} pros we approve {terms.founding.pct === 0 ? "pay no commission" : `pay only ${terms.founding.pct}%`} for{" "}
          {terms.founding.months} months. All we ask is your honest feedback.
        </p>
      )}
      <p className="pro-intro-steps-title">Signing up: 5 short steps, about 10 minutes. Stop anytime and pick up where you left off.</p>
      <ol className="pro-intro-steps">
        {STAGES.map((st) => (
          <li key={st.title}>{st.title}</li>
        ))}
      </ol>
    </section>
  );
}

/** Step 8z: Zelle, same as their mobile or another phone or email. */
function ZelleForm({ view, busy, run }: WidgetProps) {
  const [other, setOther] = useState(view.step.variant === "other");
  const [to, setTo] = useState("");
  if (!other) {
    return (
      <div className="stack">
        <button type="button" className="primary" disabled={busy} onClick={() => run(() => saveZelleAction(true))}>
          Yes, same number
        </button>
        <button type="button" className="chip" disabled={busy} onClick={() => setOther(true)}>
          No, use another
        </button>
      </div>
    );
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveZelleAction(false, to));
      }}
    >
      <label htmlFor="zelle-to">Zelle phone number or email</label>
      <input id="zelle-to" value={to} onChange={(e) => setTo(e.target.value)} autoComplete="off" placeholder="(408) 555-0142 or you@example.com" />
      <p className="fine">Only the MastiPop team sees this.</p>
      <button type="submit" className="primary" disabled={busy || !to.trim()}>
        Save
      </button>
    </form>
  );
}

/** Sign-up texts off (pilot): just the number, saved as typed. No code. */
function PhoneNumberForm({ busy, run }: WidgetProps) {
  const [to, setTo] = useState("");
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => savePhoneAction(to));
      }}
    >
      <label htmlFor="phone-number">Mobile number</label>
      <input id="phone-number" value={to} onChange={(e) => setTo(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="(408) 555-0142" />
      <p className="fine">Clients never see it. It&apos;s only for the MastiPop team and your job alerts.</p>
      <button type="submit" className="primary" disabled={busy || !to.trim()}>
        Continue
      </button>
    </form>
  );
}

function CodeForm({ view, busy, run, channel, codeTtlMinutes }: WidgetProps & { channel: "sms" | "email"; codeTtlMinutes: number }) {
  // The email they gave at step 0e is ready to go: one tap sends the code, and they can still change it.
  const [to, setTo] = useState(channel === "email" ? (view.profile.contactEmail ?? "") : "");
  const [code, setCode] = useState("");
  const [picked, setVia] = useState(channel);
  // Email is only a stand-in at the phone step: once it's confirmed, the phone is still needed.
  const emailDone = channel === "sms" && view.profile.emailVerified;
  const via = emailDone ? "sms" : picked;
  const sent = view.code && view.code.channel === via ? view.code : null;
  if (!sent) {
    return (
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => sendCode(via, to));
        }}
      >
        {emailDone && <p className="hint">Your email is confirmed. We still need your mobile so clients&apos; job alerts reach you.</p>}
        <label htmlFor="code-to">{via === "sms" ? "Mobile number" : "Email"}</label>
        <input
          id="code-to"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          inputMode={via === "sms" ? "tel" : "email"}
          autoComplete={via === "sms" ? "tel" : "email"}
          placeholder={via === "sms" ? "(408) 555-0142" : "you@example.com"}
        />
        <button type="submit" className="primary" disabled={busy || !to.trim()}>
          Send me a code
        </button>
        {channel === "sms" && via === "sms" && !emailDone && (
          <button type="button" className="linkish" onClick={() => setVia("email")}>
            Use email instead
          </button>
        )}
      </form>
    );
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => verifyCode(sent.channel, sent.to, code));
      }}
    >
      <p className="hint">
        {sent.channel === "sms" ? "I texted" : "I emailed"} a 6-digit code to {sent.shownAs}. It works for {codeTtlMinutes} minutes.
      </p>
      {sent.channel === "email" && <SpamHint />}
      {view.devCode && <p className="fine">Test build only, nothing was sent. Your code is {view.devCode}.</p>}
      <label htmlFor="code">6-digit code</label>
      <input id="code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
      <button type="submit" className="primary" disabled={busy || code.trim().length !== 6}>
        Confirm
      </button>
      <button type="button" className="linkish" disabled={busy} onClick={() => run(() => sendCode(sent.channel, sent.to))}>
        Resend
      </button>
    </form>
  );
}

function ProfileForm({ view, busy, run }: WidgetProps) {
  const p = view.profile;
  const [display, setDisplay] = useState(p.displayName ?? "");
  const [biz, setBiz] = useState(p.businessName ?? "");
  const [bio, setBio] = useState(p.bio ?? "");
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveProfileAction({ displayName: display, businessName: biz, bio }));
      }}
    >
      <p className="fine">{[p.categories.map((c) => c.label).join(", "), p.city].filter(Boolean).join(" · ")}</p>
      <label htmlFor="p-display">Name clients see</label>
      <input id="p-display" value={display} onChange={(e) => setDisplay(e.target.value)} />
      <label htmlFor="p-biz">
        Business name <span className="opt">(optional)</span>
      </label>
      <input id="p-biz" value={biz} onChange={(e) => setBiz(e.target.value)} />
      <label htmlFor="p-bio">
        A line about your work <span className="opt">(optional)</span>
      </label>
      <textarea id="p-bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={400} />
      <button type="submit" className="primary" disabled={busy || !display.trim()}>
        Looks good
      </button>
    </form>
  );
}


function Photos(props: WidgetProps & { minPhotos: number }) {
  const { view, busy, run } = props;
  return (
    <div className="stack">
      <PhotoManager {...props} manage={false} />
      {view.profile.hasLink && (
        <button type="button" className="linkish" disabled={busy} onClick={() => run(() => markDone("photos_skipped", "My link shows my work. I'll skip photos for now."))}>
          Skip, my link shows my work
        </button>
      )}
    </div>
  );
}

/** "Your photos" from any step, the preview, or after submitting: remove, add, and so replace. */
function PhotosPanel(props: WidgetProps & { minPhotos: number; onClose: () => void }) {
  return (
    <section className="stack" aria-labelledby="your-photos-title">
      <h2 id="your-photos-title" className="panel-title">
        Your photos
      </h2>
      <PhotoManager {...props} manage />
      <button type="button" className="chip" onClick={props.onClose}>
        Done with photos
      </button>
    </section>
  );
}

export function PhotoManager({ view, busy, run, minPhotos, manage }: WidgetProps & { minPhotos: number; manage: boolean }) {
  const [own, setOwn] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const live = view.profile.state === "APPROVED" || view.profile.state === "ACTIVE";
  return (
    <div className="stack">
      {view.photos.length > 0 && (
        <ul className="photo-grid" aria-label="Your photos">
          {view.photos.map((ph, i) => (
            <li key={ph.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- private photo served by the app */}
              <img src={ph.url} alt={`Your photo ${i + 1}`} />
              {ph.needsCheck && <span className="badge draft">Waiting for a check</span>}
              {asking === ph.id ? (
                <div className="photo-confirm" role="group" aria-label={`Remove photo ${i + 1}?`}>
                  <p>Remove this photo?</p>
                  <button
                    type="button"
                    className="danger"
                    disabled={busy}
                    onClick={() => {
                      setAsking(null);
                      run(() => removePhotoAction(ph.id));
                    }}
                  >
                    Yes, remove
                  </button>
                  <button type="button" className="secondary" disabled={busy} onClick={() => setAsking(null)}>
                    Keep it
                  </button>
                </div>
              ) : (
                <button type="button" className="secondary" onClick={() => setAsking(ph.id)} disabled={busy} aria-label={`Remove photo ${i + 1}`}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="fine">
        {view.photos.length} added. {minPhotos} to 5 is perfect.
        {live && " New photos get a quick check from the team before clients see them."}
      </p>
      <p className="fine">Only photos of parties you did yourself. We check every one, and profiles with photos that aren&apos;t theirs can&apos;t be approved.</p>
      <label className="check">
        <input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} />
        These are photos of my own work, and MastiPop may show them to clients.
      </label>
      <label htmlFor={manage ? "photo-files-manage" : "photo-files"} className="sr-only">
        Choose photos
      </label>
      <input
        ref={fileRef}
        id={manage ? "photo-files-manage" : "photo-files"}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []).slice(0, 12);
          e.target.value = "";
          if (!files.length) return;
          // One photo per request, resized on the phone first (and without its location data).
          run(async () => {
            let last: VendorView | null = null;
            for (const f of files) {
              const fd = new FormData();
              fd.append("photos", await shrinkPhoto(f));
              if (own) fd.set("own_work", "on");
              if (manage) fd.set("manage", "1");
              last = await uploadPhotos(fd);
            }
            return last!;
          });
        }}
      />
      <button type="button" className="primary" disabled={busy || !own} onClick={() => fileRef.current?.click()}>
        Add photos
      </button>
    </div>
  );
}

function RateCard({ view, busy, run }: WidgetProps) {
  const cats = view.profile.categories;
  const [area, setArea] = useState(view.step.variant && cats.some((c) => c.id === view.step.variant) ? view.step.variant : (cats[0]?.id ?? ""));
  const how = pricingFor(area);
  const [name, setName] = useState("");
  const [includes, setIncludes] = useState("");
  const [rule, setRule] = useState<string>(how.rules[0]);
  const [price, setPrice] = useState("");
  const [cap, setCap] = useState("");
  const [extra, setExtra] = useState("");
  const [minHours, setMinHours] = useState("");
  const [seatExtra, setSeatExtra] = useState("");
  const reset = () => {
    setSeatExtra("");
    setName("");
    setIncludes("");
    setPrice("");
    setCap("");
    setExtra("");
    setMinHours("");
  };
  const pickArea = (a: string) => {
    setArea(a);
    setRule(pricingFor(a).rules[0]);
  };
  const showCap = rule === "tiered" || (rule === "flat" && how.kidsCap);
  // Step 1t: bringing kids' tables and chairs costs more, so each activity price keeps that extra too.
  const askSeat = area === "activities" && view.kidsSeating?.costsMore === true;
  const add = () => {
    const money = toCents(price);
    const pkg = {
      category: area,
      name: name.trim(),
      includes: includes.trim() || null,
      priceRule: rule,
      ...(rule === "flat" || rule === "tiered" ? { baseCents: money } : { rateCents: money }),
      ...(showCap && cap ? { capKids: toInt(cap) } : {}),
      ...(rule === "tiered" ? { extraPerKidCents: toCents(extra) ?? (extra.trim() === "0" ? 0 : null) } : {}),
      ...(rule === "hourly" ? { minHours: Number(minHours) || null } : {}),
      ...(askSeat ? { seatingExtraCents: toCents(seatExtra) } : {}),
    };
    run(async () => {
      const v = await savePackageAction(pkg);
      if (!v.error) reset();
      return v;
    });
  };
  const anyConfirmed = view.packages.some((k) => k.confirmed);
  const inArea = view.packages.some((k) => k.category === area);
  const priceLabel = rule === "tiered" ? "Price for the group ($)" : rule === "flat" ? "Price ($)" : `${how.ruleLabels[rule as keyof typeof how.ruleLabels] ?? "Price"} ($)`;
  return (
    <div className="stack">
      {view.packages.length > 0 && (
        <ul className="venue-list" aria-label="Your prices">
          {view.packages.map((k) => (
            <li key={k.id} className="pkg">
              <div className="pkg-head">
                <p className="pkg-name">{k.name}</p>
                <span className={k.confirmed ? "badge ok" : "badge draft"}>{k.confirmed ? "Confirmed" : "Draft"}</span>
              </div>
              <p className="pkg-price">{k.price}</p>
              {cats.length > 1 && <p className="venue-meta">{k.categoryLabel}</p>}
              {k.includes && <p className="venue-meta">{k.includes}</p>}
              {k.needsSeatingExtra && !k.seatingExtraCents && <SeatingExtraField pkgId={k.id} name={k.name} busy={busy} run={run} />}
              <div className="chips">
                {!k.confirmed && (
                  <button type="button" className="primary" disabled={busy} onClick={() => run(() => confirmPackageAction(k.id))} aria-label={`Confirm ${k.name}`}>
                    Confirm
                  </button>
                )}
                <button type="button" className="linkish" disabled={busy} onClick={() => run(() => removePackageAction(k.id))} aria-label={`Remove ${k.name}`}>
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {view.step.readAreas?.includes(area) && (
        <div className="stack">
          <label htmlFor="pricelist-file">
            Have a rate card or flyer? Add a photo or PDF and I&apos;ll list your {how.noun}s and prices for you to check.
          </label>
          <input
            id="pricelist-file"
            type="file"
            accept="image/*,application/pdf"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const fd = new FormData();
              fd.set("file", f);
              e.target.value = "";
              run(() => uploadPriceList(fd));
            }}
          />
          {busy && <p className="fine" role="status">Reading your list…</p>}
        </div>
      )}
      <fieldset className="stack">
        <legend>{inArea ? `Add another ${how.noun}` : `Add ${how.withArticle}`}</legend>
        {cats.length > 1 && (
          <label>
            Which area
            <select value={area} onChange={(e) => pickArea(e.target.value)}>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label htmlFor="pk-name">{how.nameLabel}</label>
        <input id="pk-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={how.namePlaceholder} />
        <label htmlFor="pk-inc">
          What&apos;s included <span className="opt">(optional)</span>
        </label>
        <input id="pk-inc" value={includes} onChange={(e) => setIncludes(e.target.value)} placeholder={how.includesPlaceholder} />
        {how.rules.length > 1 && (
          <>
            <label htmlFor="pk-rule">How you charge</label>
            <select id="pk-rule" value={rule} onChange={(e) => setRule(e.target.value)}>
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
            {priceLabel}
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
              <input value={seatExtra} onChange={(e) => setSeatExtra(e.target.value)} inputMode="decimal" />
            </label>
          )}
          {rule === "hourly" && (
            <label>
              Minimum hours
              <input value={minHours} onChange={(e) => setMinHours(e.target.value)} inputMode="decimal" />
            </label>
          )}
        </div>
        <button type="button" className="primary" disabled={busy || !name.trim() || !price.trim() || (askSeat && toCents(seatExtra) === null)} onClick={add}>
          {`Add ${how.noun}`}
        </button>
      </fieldset>
      <button type="button" className="linkish" disabled={busy || !anyConfirmed} onClick={() => run(() => markDone("prices_done", "That's all my prices for now."))}>
        That&apos;s all my prices
      </button>
    </div>
  );
}

function TravelFee({ view, busy, save }: WidgetProps) {
  const [mode, setMode] = useState<"free" | "outside" | null>(null);
  const [cities, setCities] = useState<string[]>(view.profile.city ? [view.profile.city] : []);
  const [fee, setFee] = useState("");
  const toggle = (c: string) => setCities((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));
  return (
    <div className="stack">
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
              {view.cities.map((c) => (
                <Chip key={c} pressed={cities.includes(c)} onClick={() => toggle(c)} disabled={busy}>
                  {c}
                </Chip>
              ))}
            </div>
          </fieldset>
          <label htmlFor="fee">Fee outside those ($)</label>
          <input id="fee" value={fee} onChange={(e) => setFee(e.target.value)} inputMode="decimal" />
        </>
      )}
      <button
        type="button"
        className="primary"
        disabled={busy || !mode || (mode === "outside" && (!cities.length || toCents(fee) === null))}
        onClick={() =>
          mode === "free"
            ? save([{ field: "travel_fee_rule", value: { fee_outside_cents: 0, note: "no travel fee" } }], "I don't charge for travel.")
            : save([{ field: "travel_fee_rule", value: { free_cities: cities, fee_outside_cents: toCents(fee) } }], `Free inside ${cities.join(", ")}, $${fee.replace(/^\$/, "")} outside.`)
        }
      >
        Save
      </button>
    </div>
  );
}

function Area({ view, busy, save }: WidgetProps) {
  const [cities, setCities] = useState<string[]>(view.profile.city && view.cities.includes(view.profile.city) ? [view.profile.city] : []);
  const [sat, setSat] = useState(true);
  const [sun, setSun] = useState(true);
  const toggle = (c: string) => setCities((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));
  return (
    <div className="stack">
      <fieldset>
        <legend>Cities you&apos;ll travel to</legend>
        <div className="chips">
          {view.cities.map((c) => (
            <Chip key={c} pressed={cities.includes(c)} onClick={() => toggle(c)} disabled={busy}>
              {c}
            </Chip>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Open on weekends</legend>
        <div className="chips">
          <Chip pressed={sat} onClick={() => setSat(!sat)} disabled={busy}>
            Saturdays
          </Chip>
          <Chip pressed={sun} onClick={() => setSun(!sun)} disabled={busy}>
            Sundays
          </Chip>
        </div>
      </fieldset>
      <button
        type="button"
        className="primary"
        disabled={busy || !cities.length}
        onClick={() =>
          save(
            [
              { field: "service_area", value: { cities } },
              { field: "weekends", value: { sat, sun } },
            ],
            `I travel to ${cities.join(", ")}. Weekends: ${[sat && "Saturdays", sun && "Sundays"].filter(Boolean).join(" and ") || "no"}.`,
          )
        }
      >
        Save
      </button>
    </div>
  );
}

function Ticks({ busy, run }: WidgetProps) {
  const [age, setAge] = useState(false);
  const [channel, setChannel] = useState<"sms" | "whatsapp" | null>(null);
  return (
    <div className="stack">
      <label className="check">
        <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} />
        I&apos;m 18 or older
      </label>
      <fieldset className="choice-group">
        <legend>How should I tell you about new parties?</legend>
        <label className="check">
          <input type="radio" name="alerts" checked={channel === "whatsapp"} onChange={() => setChannel("whatsapp")} />
          WhatsApp
        </label>
        <label className="check">
          <input type="radio" name="alerts" checked={channel === "sms"} onChange={() => setChannel("sms")} />
          Text message
        </label>
      </fieldset>
      <p className="fine">
        MastiPop will message you about jobs and your profile. Message and data rates may apply. Reply STOP to opt out.
      </p>
      <button type="button" className="primary" disabled={busy || !age || !channel} onClick={() => channel && run(() => confirmTicksAction(age, channel))}>
        Continue
      </button>
    </div>
  );
}

/** Messages with the MastiPop team after sending the profile, and a box to answer (words, plus a photo or PDF). */
function TeamInbox({ view, busy, run }: WidgetProps) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const inbox = view.inbox!;
  return (
    <section className="stack" aria-labelledby="team-title">
      <h2 id="team-title" className="sr-only">
        Messages with the MastiPop team
      </h2>
      <ul className="team-thread">
        {inbox.thread.map((t) => (
          <li key={t.id} className={t.fromTeam ? "team" : "me"}>
            <span className="fine">
              {t.fromTeam ? "MastiPop team" : "You"} · {t.atText}
            </span>
            <p>{t.body}</p>
          </li>
        ))}
      </ul>
      {view.step.variant !== "declined" && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData();
            fd.set("text", text);
            if (file) fd.set("file", file);
            run(async () => {
              const v = await replyToTeam(fd);
              if (!v.error) {
                setText("");
                setFile(null);
                if (fileRef.current) fileRef.current.value = "";
              }
              return v;
            });
          }}
        >
          <label htmlFor="team-reply">{view.step.variant === "needs_info" ? "Your reply to the team" : "Write to the team"}</label>
          <textarea id="team-reply" rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />
          <label htmlFor="team-file">Add a photo or PDF (optional)</label>
          <input ref={fileRef} id="team-file" type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <button type="submit" className="primary" disabled={busy || (!text.trim() && !file)}>
            Send to the team
          </button>
        </form>
      )}
    </section>
  );
}

function Upload({ kind, label, busy, run }: { kind: string; label: string; busy: boolean; run: Run }) {
  return (
    <div className="stack">
      <label htmlFor={`doc-${kind}`}>{label}</label>
      <input
        id={`doc-${kind}`}
        type="file"
        accept="image/*,application/pdf"
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const fd = new FormData();
          fd.set("kind", kind);
          fd.set("file", f);
          run(() => uploadDocument(fd));
        }}
      />
    </div>
  );
}

const PERMITS = [
  ["cfo_class_a", "CFO Class A"],
  ["cfo_class_b", "CFO Class B"],
  ["retail_permit", "Retail or commercial kitchen permit"],
  ["none", "None yet"],
] as const;

function Permit({ view, busy, run, save }: WidgetProps) {
  if (view.step.variant === "permit_photo" && view.profile.bakerPermit) {
    return <Upload kind={view.profile.bakerPermit} label="Photo of your permit" busy={busy} run={run} />;
  }
  return (
    <div className="chips">
      {PERMITS.map(([v, l]) => (
        <Chip key={v} onClick={() => save([{ field: "baker_permit", value: v }], v === "none" ? "I don't have a permit yet." : `I have a ${l} permit.`)} disabled={busy}>
          {l}
        </Chip>
      ))}
    </div>
  );
}

function YesNo({ field, yes, no, busy, save }: { field: string; yes: string; no: string; busy: boolean; save: Save }) {
  return (
    <div className="chips">
      <Chip onClick={() => save([{ field, value: true }], yes)} disabled={busy}>
        Yes
      </Chip>
      <Chip onClick={() => save([{ field, value: false }], no)} disabled={busy}>
        No
      </Chip>
    </div>
  );
}

function CategoryAsk({ view, busy, run, save }: WidgetProps) {
  const v = view.step.variant;
  if (v === "cosmetic_grade") return <YesNo field="cosmetic_grade" yes="Yes, cosmetic-grade." no="No, not cosmetic-grade." busy={busy} save={save} />;
  if (v === "borax_free") return <YesNo field="borax_free" yes="Yes, borax-free." no="No, it has borax." busy={busy} save={save} />;
  if (v === "jumpers") return <YesNo field="rents_jumpers" yes="Yes, I rent jumpers." no="No jumpers." busy={busy} save={save} />;
  if (v === "insurance") return <JumperInsurance busy={busy} run={run} save={save} />;
  if (v === "cake_delivery") return <CakeDelivery view={view} busy={busy} save={save} />;
  if (v === "rental_details") return <RentalDetails busy={busy} save={save} />;
  return <ReturnGift busy={busy} save={save} />;
}

/** Jumper insurance: asked, never required. A certificate can be added now or later. */
function JumperInsurance({ busy, run, save }: { busy: boolean; run: Run; save: Save }) {
  const [has, setHas] = useState<boolean | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const done = () => {
    if (!has || !file) return save([{ field: "has_jumper_insurance", value: !!has }], has ? "Yes, my jumpers are insured." : "No insurance for my jumpers.");
    run(async () => {
      const fd = new FormData();
      fd.set("kind", "insurance");
      fd.set("file", file);
      const v = await uploadDocument(fd);
      if (v.error) return v;
      return saveAnswers([{ field: "has_jumper_insurance", value: true }], "Yes, my jumpers are insured.");
    });
  };
  return (
    <div className="stack">
      <fieldset>
        <legend>Liability insurance for your jumpers?</legend>
        <div className="chips">
          <Chip pressed={has === true} onClick={() => setHas(true)} disabled={busy}>
            Yes, they&apos;re insured
          </Chip>
          <Chip pressed={has === false} onClick={() => setHas(false)} disabled={busy}>
            No insurance
          </Chip>
        </div>
      </fieldset>
      {has && (
        <>
          <label htmlFor="doc-insurance">
            Add your certificate <span className="opt">(optional, you can add it later)</span>
          </label>
          <input id="doc-insurance" type="file" accept="image/*,application/pdf" disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </>
      )}
      <button type="button" className="primary" disabled={busy || has === null} onClick={done}>
        Save
      </button>
    </div>
  );
}

type FeeChoice = "included" | "fee" | "other";

/** One extra charge: included, a fee, or the third way (pickup only, drop-off, no generator). */
function FeeAsk({
  legend,
  options,
  choice,
  setChoice,
  fee,
  setFee,
  feeLabel,
  busy,
}: {
  legend: string;
  options: [FeeChoice, string][];
  choice: FeeChoice | null;
  setChoice: (c: FeeChoice) => void;
  fee: string;
  setFee: (s: string) => void;
  feeLabel: string;
  busy: boolean;
}) {
  return (
    <fieldset className="stack">
      <legend>{legend}</legend>
      <div className="chips">
        {options.map(([c, l]) => (
          <Chip key={c} pressed={choice === c} onClick={() => setChoice(c)} disabled={busy}>
            {l}
          </Chip>
        ))}
      </div>
      {choice === "fee" && (
        <label>
          {feeLabel}
          <input value={fee} onChange={(e) => setFee(e.target.value)} inputMode="decimal" />
        </label>
      )}
    </fieldset>
  );
}

/** Step 8b for rentals: extra charges, how long a rental covers, setup and pickup times. */
function RentalDetails({ busy, save }: { busy: boolean; save: Save }) {
  const [delivery, setDelivery] = useState<FeeChoice | null>(null);
  const [deliveryFee, setDeliveryFee] = useState("");
  const [setup, setSetup] = useState<FeeChoice | null>(null);
  const [setupFee, setSetupFee] = useState("");
  const [generator, setGenerator] = useState<FeeChoice | null>(null);
  const [generatorFee, setGeneratorFee] = useState("");
  const [span, setSpan] = useState<"hours" | "day" | null>(null);
  const [hours, setHours] = useState("");
  const [extraHour, setExtraHour] = useState("");
  const [setupWhen, setSetupWhen] = useState<"party_day" | "day_before_ok" | null>(null);
  const [pickupWhen, setPickupWhen] = useState<"after_party" | "next_day" | null>(null);
  const [other, setOther] = useState("");
  const money = (s: string) => (/^\s*\$?\s*0*\s*$/.test(s) && s.trim() !== "" ? 0 : toCents(s));
  const feeOk = (c: FeeChoice | null, s: string) => c !== null && (c !== "fee" || money(s) !== null);
  const hoursN = toInt(hours);
  const ok =
    feeOk(delivery, deliveryFee) &&
    feeOk(setup, setupFee) &&
    feeOk(generator, generatorFee) &&
    (span === "day" || (span === "hours" && hoursN !== null && hoursN >= 1 && hoursN <= 24 && (extraHour.trim() === "" || money(extraHour) !== null))) &&
    setupWhen !== null &&
    pickupWhen !== null;
  const usd = (c: number) => `$${(c / 100).toString()}`;
  const submit = () => {
    const dFee = delivery === "fee" ? money(deliveryFee)! : undefined;
    const sFee = setup === "fee" ? money(setupFee)! : undefined;
    const gFee = generator === "fee" ? money(generatorFee)! : undefined;
    const xh = span === "hours" && extraHour.trim() !== "" ? money(extraHour)! : undefined;
    const value = {
      delivery: delivery === "other" ? "pickup_only" : delivery,
      ...(dFee !== undefined ? { delivery_fee_cents: dFee } : {}),
      setup: setup === "other" ? "drop_off" : setup,
      ...(sFee !== undefined ? { setup_fee_cents: sFee } : {}),
      generator: generator === "other" ? "none" : generator,
      ...(gFee !== undefined ? { generator_fee_cents: gFee } : {}),
      hours_included: span === "day" ? null : hoursN,
      ...(xh !== undefined ? { extra_hour_cents: xh } : {}),
      setup_timing: setupWhen,
      pickup_timing: pickupWhen,
      ...(other.trim() ? { other_charges: other.trim() } : {}),
    };
    const label = [
      dFee !== undefined ? `Delivery ${usd(dFee)}` : delivery === "included" ? "Delivery included" : "Pickup only",
      sFee !== undefined ? `setup ${usd(sFee)}` : setup === "included" ? "setup included" : "drop-off, no setup",
      gFee !== undefined ? `generator ${usd(gFee)}` : generator === "included" ? "generator included" : "no generator",
      span === "day" ? "a rental covers the whole day" : `a rental covers ${hoursN} hours${xh !== undefined ? `, ${usd(xh)} per extra hour` : ""}`,
      setupWhen === "day_before_ok" ? "I can set up the day before" : "I set up on party day",
      pickupWhen === "next_day" ? "pickup the next day" : "pickup after the party",
    ].join(", ");
    save([{ field: "rental_details", value }], `${label}.${other.trim() ? ` Also: ${other.trim()}` : ""}`);
  };
  return (
    <div className="stack">
      <FeeAsk
        legend="Delivery to the venue"
        options={[["included", "Included"], ["fee", "Extra fee"], ["other", "Pickup only"]]}
        choice={delivery}
        setChoice={setDelivery}
        fee={deliveryFee}
        setFee={setDeliveryFee}
        feeLabel="Delivery fee ($)"
        busy={busy}
      />
      <FeeAsk
        legend="Setup and takedown"
        options={[["included", "Included"], ["fee", "Extra fee"], ["other", "Drop-off only"]]}
        choice={setup}
        setChoice={setSetup}
        fee={setupFee}
        setFee={setSetupFee}
        feeLabel="Setup fee ($)"
        busy={busy}
      />
      <FeeAsk
        legend="A generator, for outdoor parties with no power"
        options={[["included", "Included"], ["fee", "Extra fee"], ["other", "No generator"]]}
        choice={generator}
        setChoice={setGenerator}
        fee={generatorFee}
        setFee={setGeneratorFee}
        feeLabel="Generator fee ($)"
        busy={busy}
      />
      <fieldset className="stack">
        <legend>How long does a rental cover?</legend>
        <div className="chips">
          <Chip pressed={span === "hours"} onClick={() => setSpan("hours")} disabled={busy}>
            A set number of hours
          </Chip>
          <Chip pressed={span === "day"} onClick={() => setSpan("day")} disabled={busy}>
            The whole day
          </Chip>
        </div>
        {span === "hours" && (
          <div className="grid2">
            <label>
              Hours included
              <input value={hours} onChange={(e) => setHours(e.target.value)} inputMode="numeric" />
            </label>
            <label>
              Each extra hour ($) <span className="opt">(optional)</span>
              <input value={extraHour} onChange={(e) => setExtraHour(e.target.value)} inputMode="decimal" />
            </label>
          </div>
        )}
      </fieldset>
      <fieldset>
        <legend>When do you set up?</legend>
        <div className="chips">
          <Chip pressed={setupWhen === "party_day"} onClick={() => setSetupWhen("party_day")} disabled={busy}>
            On party day, before it starts
          </Chip>
          <Chip pressed={setupWhen === "day_before_ok"} onClick={() => setSetupWhen("day_before_ok")} disabled={busy}>
            The day before works too
          </Chip>
        </div>
      </fieldset>
      <fieldset>
        <legend>When do you pick up?</legend>
        <div className="chips">
          <Chip pressed={pickupWhen === "after_party"} onClick={() => setPickupWhen("after_party")} disabled={busy}>
            Right after the party
          </Chip>
          <Chip pressed={pickupWhen === "next_day"} onClick={() => setPickupWhen("next_day")} disabled={busy}>
            The next day
          </Chip>
        </div>
      </fieldset>
      <label htmlFor="rent-other">
        Any other charges? <span className="opt">(optional)</span>
      </label>
      <input id="rent-other" value={other} onChange={(e) => setOther(e.target.value)} maxLength={300} placeholder="Like a cleaning or stairs fee" />
      <button type="button" className="primary" disabled={busy || !ok} onClick={submit}>
        Save
      </button>
    </div>
  );
}

/** Step 8b for bakers: delivery to the venue (MastiPop prefers it), with the suggested fees filled in. */
function CakeDelivery({ view, busy, save }: { view: VendorView; busy: boolean; save: Save }) {
  const suggest = view.step.suggestCents ?? {};
  const dollars = (c: number | undefined) => (c === undefined ? "" : String(c / 100));
  const [delivers, setDelivers] = useState<boolean | null>(null);
  const [same, setSame] = useState(dollars(suggest.same_city));
  const [bay, setBay] = useState(dollars(suggest.bay_area));
  const city = view.profile.city ?? "your city";
  const fee = (s: string) => (/^\s*\$?\s*0*\s*$/.test(s) && s.trim() !== "" ? 0 : toCents(s));
  const ok = delivers === false || (delivers === true && fee(same) !== null && fee(bay) !== null);
  return (
    <div className="stack">
      <p className="fine">MastiPop prefers pros who can deliver the cake to the party venue, so the family doesn&apos;t have to pick it up.</p>
      <fieldset>
        <legend>Can you deliver to the party venue?</legend>
        <div className="chips">
          <Chip pressed={delivers === true} onClick={() => setDelivers(true)} disabled={busy}>
            Yes, I deliver
          </Chip>
          <Chip pressed={delivers === false} onClick={() => setDelivers(false)} disabled={busy}>
            Pickup only
          </Chip>
        </div>
      </fieldset>
      {delivers && (
        <>
          <p className="fine">
            MastiPop recommends ${dollars(suggest.same_city)} in {city} and ${dollars(suggest.bay_area)} to other Bay Area cities. Change them if you like; put 0 if it&apos;s free.
          </p>
          <div className="grid2">
            <label>
              Delivery in {city} ($)
              <input value={same} onChange={(e) => setSame(e.target.value)} inputMode="decimal" />
            </label>
            <label>
              Other Bay Area cities ($)
              <input value={bay} onChange={(e) => setBay(e.target.value)} inputMode="decimal" />
            </label>
          </div>
        </>
      )}
      <button
        type="button"
        className="primary"
        disabled={busy || !ok}
        onClick={() =>
          save(
            [
              {
                field: "cake_delivery",
                value: delivers ? { delivers_to_venue: true, same_city_fee_cents: fee(same), bay_area_fee_cents: fee(bay) } : { delivers_to_venue: false },
              },
            ],
            delivers ? `I deliver: $${(fee(same)! / 100).toString()} in ${city}, $${(fee(bay)! / 100).toString()} elsewhere in the Bay Area.` : "Pickup only, no delivery.",
          )
        }
      >
        Save
      </button>
    </div>
  );
}

function ReturnGift({ busy, save }: { busy: boolean; save: Save }) {
  const [minQty, setMinQty] = useState("");
  const [lead, setLead] = useState("");
  const [delivers, setDelivers] = useState<boolean | null>(null);
  const [fee, setFee] = useState("");
  const [theme, setTheme] = useState(true);
  const [generic, setGeneric] = useState(false);
  const [tags, setTags] = useState(false);
  const [packed, setPacked] = useState(true);
  const ok = toInt(minQty) !== null && /^\d+$/.test(lead) && delivers !== null;
  return (
    <div className="stack">
      <div className="grid2">
        <label>
          Minimum order (gifts)
          <input value={minQty} onChange={(e) => setMinQty(e.target.value)} inputMode="numeric" />
        </label>
        <label>
          Days&apos; notice
          <input value={lead} onChange={(e) => setLead(e.target.value)} inputMode="numeric" />
        </label>
      </div>
      <fieldset>
        <legend>Deliver to the venue on party day?</legend>
        <div className="chips">
          <Chip pressed={delivers === true} onClick={() => setDelivers(true)} disabled={busy}>
            Yes
          </Chip>
          <Chip pressed={delivers === false} onClick={() => setDelivers(false)} disabled={busy}>
            Pickup only
          </Chip>
        </div>
      </fieldset>
      {delivers && (
        <label>
          Delivery fee ($, 0 if free)
          <input value={fee} onChange={(e) => setFee(e.target.value)} inputMode="decimal" />
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={theme} onChange={(e) => setTheme(e.target.checked)} />
        Made to the party theme
      </label>
      <label className="check">
        <input type="checkbox" checked={generic} onChange={(e) => setGeneric(e.target.checked)} />
        Generic packs too
      </label>
      <label className="check">
        <input type="checkbox" checked={tags} onChange={(e) => setTags(e.target.checked)} />
        Personalised name tags
      </label>
      <label className="check">
        <input type="checkbox" checked={packed} onChange={(e) => setPacked(e.target.checked)} />
        Packed per kid
      </label>
      <button
        type="button"
        className="primary"
        disabled={busy || !ok}
        onClick={() =>
          save(
            [
              {
                field: "return_gift",
                value: {
                  min_qty: toInt(minQty),
                  lead_days: Number(lead),
                  delivers_to_venue: delivers,
                  ...(delivers ? { delivery_fee_cents: toCents(fee) ?? 0 } : {}),
                  made_to_theme: theme,
                  generic,
                  name_tags: tags,
                  packed_per_kid: packed,
                },
              },
            ],
            `Minimum ${minQty} gifts, ${lead} days' notice, ${delivers ? "I deliver to the venue" : "pickup only"}.`,
          )
        }
      >
        Save
      </button>
    </div>
  );
}

function Preview({ view, busy, run }: WidgetProps) {
  const p = view.profile;
  return (
    <div className="stack">
      <div className="preview" aria-label="How clients see you">
        <p className="fine">How clients see you</p>
        <h3>{p.displayName}</h3>
        <p className="venue-meta">{[p.categories.map((c) => c.label).join(", "), p.city].filter(Boolean).join(" · ")}</p>
        {p.bio && <p>{p.bio}</p>}
        {view.photos.length > 0 && (
          <ul className="photo-grid">
            {view.photos.slice(0, 3).map((ph, i) => (
              <li key={ph.id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- private photo served by the app */}
                <img src={ph.url} alt={`Work photo ${i + 1}`} />
              </li>
            ))}
          </ul>
        )}
        {view.kidsSeating && <p className="fine">{view.kidsSeating.words}</p>}
        {view.activityAges.some((x) => x.ages) && (
          <ul className="ages-list" aria-label="Ages per activity">
            {view.activityAges
              .filter((x) => x.ages)
              .map((x) => (
                <li key={x.key} className="fine">
                  {x.label}: {describeAges(x.ages!)}
                </li>
              ))}
          </ul>
        )}
        <ul className="venue-list">
          {view.packages
            .filter((k) => k.confirmed)
            .map((k) => (
              <li key={k.id} className="pkg">
                <p className="pkg-name">{k.name}</p>
                <p className="pkg-price">{k.price}</p>
              </li>
            ))}
        </ul>
        <p className="fine">Clients see the name above, never your contact details.</p>
      </div>
      {view.nextMissing && <p className="hint">Before you submit, I still need {view.nextMissing}.</p>}
      <button type="button" className="primary" disabled={busy || !!view.nextMissing} onClick={() => run(submitAction)}>
        Submit for review
      </button>
    </div>
  );
}
