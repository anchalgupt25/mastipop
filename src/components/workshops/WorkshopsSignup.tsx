"use client";
// /workshops sign-up. Step 1 (email, what you teach, city) saves the sign-up; step 2 (how much
// you teach, what's hardest, where you'd host, mobile) is optional and joins the same row through
// the token step 1 returns. Both post to Server Actions, so they work before the page's JavaScript
// has loaded too (the source then reads "direct").
import { startTransition, useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { joinWorkshops, sendWorkshopDetails, type WorkshopDetailsState, type WorkshopJoinState } from "@/app/workshops/actions";
import { track } from "@/analytics/client";
import { WORKSHOP_BLOCKERS, WORKSHOP_CITIES, WORKSHOP_STAGES, WORKSHOP_TEACH, WORKSHOP_VENUES } from "@/workshops/options";
import { WORKSHOP_UTM_KEYS, workshopSource } from "@/workshops/source";

const AGAIN = "Sorry, we couldn't save that. Please try again in a minute.";
// detail is only ever set on preview links (see actions.ts).
const withDetail = (detail?: string) => (detail ? `${AGAIN} (Preview: ${detail})` : AGAIN);
const BAD_EMAIL = "Please enter a valid email, like name@example.com.";

type Tracking = { source: string; utm: Record<string, string> };
const DIRECT: Tracking = { source: "direct", utm: {} };
let cached: Tracking | undefined;

/** Read once per page load (the address and referrer don't change while the visitor is here). */
function readTracking(): Tracking {
  if (cached) return cached;
  const q = new URLSearchParams(window.location.search);
  const utm: Record<string, string> = {};
  for (const k of WORKSHOP_UTM_KEYS) {
    const v = q.get(k)?.trim();
    if (v) utm[k] = v.slice(0, 100);
  }
  cached = {
    source: workshopSource({
      src: q.get("src"),
      utm_source: q.get("utm_source"),
      referrer: document.referrer,
      ownHost: window.location.hostname,
    }),
    utm,
  };
  return cached;
}
const noSubscribe = () => () => {};

export function WorkshopsSignup() {
  const [join, joinAction, joining] = useActionState<WorkshopJoinState, FormData>(joinWorkshops, { status: "idle" });
  const tracking = useSyncExternalStore(noSubscribe, readTracking, () => DIRECT);
  const [clientError, setClientError] = useState<string | null>(null);
  const tracked = useRef<WorkshopJoinState | null>(null);
  const doneHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    track("workshops_view", { source: readTracking().source });
  }, []);

  useEffect(() => {
    if (join.status === "joined" && tracked.current !== join) {
      tracked.current = join;
      track("workshops_submit", { source: join.source });
      doneHeading.current?.focus();
    }
  }, [join]);

  if (join.status === "joined") {
    return (
      <div className="ws-done" aria-live="polite">
        <h3 tabIndex={-1} ref={doneHeading}>
          Thank you!
        </h3>
        <p className="ws-done-note">You&apos;re on the list. We&apos;ll be in touch as soon as we&apos;re ready to launch.</p>
        <Details token={join.token} />
      </div>
    );
  }

  const serverErrors = join.status === "invalid" ? join.errors : {};
  const message = clientError ?? (join.status === "failed" ? withDetail(join.detail) : (serverErrors.email ?? serverErrors.teach ?? serverErrors.city ?? null));

  return (
    <form
      className="ws-form"
      action={joinAction}
      aria-label="Get early access to MastiPop Workshops"
      noValidate
      onSubmit={(e) => {
        // Quick checks before the round trip; the server checks the same things again. The form is
        // sent from here (not by the browser), so what they typed stays filled in if something fails.
        e.preventDefault();
        const f = e.currentTarget;
        const email = (f.elements.namedItem("email") as HTMLInputElement).value.trim();
        const teach = (f.elements.namedItem("teach") as HTMLSelectElement).value;
        const city = (f.elements.namedItem("city") as HTMLSelectElement).value;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          setClientError(BAD_EMAIL);
          (f.elements.namedItem("email") as HTMLInputElement).focus();
        } else if (!teach || !city) {
          setClientError("Pick what you teach and where.");
        } else {
          setClientError(null);
          const data = new FormData(f);
          startTransition(() => joinAction(data));
        }
      }}
    >
      <input type="hidden" name="source" value={tracking.source} />
      {Object.entries(tracking.utm).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <p className="ws-hp" aria-hidden="true">
        <label>
          Leave empty <input name="company" tabIndex={-1} autoComplete="off" />
        </label>
      </p>

      <div className="ws-full">
        <label htmlFor="ws-email" className="sr-only">
          Email
        </label>
        <input id="ws-email" name="email" type="email" autoComplete="email" placeholder="Your email" required aria-invalid={message === BAD_EMAIL || undefined} />
      </div>

      <div>
        <label htmlFor="ws-teach" className="sr-only">
          What you teach
        </label>
        <select id="ws-teach" name="teach" required defaultValue="">
          <option value="" disabled>
            I teach...
          </option>
          {WORKSHOP_TEACH.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="ws-city" className="sr-only">
          City
        </label>
        <select id="ws-city" name="city" required defaultValue="">
          <option value="" disabled>
            In...
          </option>
          {WORKSHOP_CITIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>

      {message && (
        <p className="ws-err" role="alert">
          {message}
        </p>
      )}
      <button className="ws-go" type="submit" disabled={joining}>
        {joining ? "Saving..." : "Get early access, free"}
      </button>
      <p className="ws-fine">$0 a month to start. No spam.</p>
    </form>
  );
}

function Details({ token }: { token: string }) {
  const [state, action, sending] = useActionState<WorkshopDetailsState, FormData>(sendWorkshopDetails, { status: "idle" });
  const answered = useRef<Record<string, boolean>>({});

  useEffect(() => {
    if (state.status === "saved") track("workshops_details", answered.current);
  }, [state]);

  if (state.status === "saved") return <p>Thanks for the answers. Know someone talented? Send them this page.</p>;

  const error = state.status === "failed" ? withDetail(state.detail) : state.status === "invalid" ? Object.values(state.errors)[0] : null;
  return (
    <>
      <p>Optional: a few quick questions to help us build it for you.</p>
      <form
        className="ws-form"
        action={action}
        aria-label="A few quick questions"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget;
          const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement).value.trim() !== "";
          // Which questions were answered, never the answers' contact details.
          answered.current = {
            stage: v("stage"),
            blocker: v("blocker"),
            venue: v("venue"),
            phone: v("phone"),
          };
          const data = new FormData(f);
          startTransition(() => action(data));
        }}
      >
        <input type="hidden" name="token" value={token} />
        <div className="ws-full">
          <label htmlFor="ws-stage" className="sr-only">
            How much do you teach today?
          </label>
          <select id="ws-stage" name="stage" defaultValue="">
            <option value="">How much do you teach today?</option>
            {WORKSHOP_STAGES.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </div>
        <div className="ws-full">
          <label htmlFor="ws-blocker" className="sr-only">
            What&apos;s hardest right now?
          </label>
          <select id="ws-blocker" name="blocker" defaultValue="">
            <option value="">What&apos;s hardest right now?</option>
            {WORKSHOP_BLOCKERS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </div>
        <div className="ws-full">
          <label htmlFor="ws-venue" className="sr-only">
            Where would you host?
          </label>
          <select id="ws-venue" name="venue" defaultValue="">
            <option value="">Where would you host?</option>
            {WORKSHOP_VENUES.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </div>
        <div className="ws-full">
          <label htmlFor="ws-phone" className="sr-only">
            Mobile (optional)
          </label>
          <input
            id="ws-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            placeholder="Mobile, for a text when you're in (optional)"
            aria-invalid={state.status === "invalid" && !!state.errors.phone ? true : undefined}
          />
        </div>
        {error && (
          <p className="ws-err" role="alert">
            {error}
          </p>
        )}
        <button className={`ws-go ws-ghost`} type="submit" disabled={sending}>
          {sending ? "Sending..." : "Send"}
        </button>
      </form>
    </>
  );
}
