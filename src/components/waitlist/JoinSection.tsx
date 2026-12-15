"use client";
// The parents' waitlist form (docs/flows/01-waitlist-site.md § Forms), on /waitlist. Pros don't join a
// waitlist any more: their sign-up is live at /pro.
import { startTransition, useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { joinWaitlist, type WaitlistState } from "@/app/actions";
import { track } from "@/analytics/client";
import { HOST_CITIES } from "@/waitlist/options";
import { detectSource, UTM_KEYS } from "@/waitlist/source";
import { Tick } from "./Icons";

const PERKS = ["Free early access", "Packages built around your child and budget", "One price for your whole party, with nothing added at checkout"];

/** The parents' form. #join and #host links scroll to it. */
export function JoinSection({ timezone }: { timezone: string }) {
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    track("waitlist_view", { source: detectSource(readParams()), kind: "host" });
    const fromHash = () => {
      const h = window.location.hash.slice(1);
      if (h === "host" || h === "join") section.current?.scrollIntoView({ block: "start" });
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  return (
    <section id="join" className="wrap join-wrap" ref={section} aria-labelledby="join-title">
      <div className="join">
        <div className="join-side">
          <span className="kicker">Early access</span>
          <h2 id="join-title">Be the first to plan with Mia.</h2>
          <p>We&apos;re inviting a small group of families first. Join for a free early invite.</p>
          <ul className="perks">
            {PERKS.map((p) => (
              <li key={p}>
                <Tick size={18} />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <WaitlistForm timezone={timezone} />
        </div>
      </div>
    </section>
  );
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** This month ("YYYY-MM") in the business timezone, read in the browser so it's never the build's month. */
function useThisMonth(timeZone: string): string | null {
  return useSyncExternalStore(
    () => () => {},
    () => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7),
    () => null,
  );
}

/** Month and Year dropdowns that never offer a month that has already passed. */
function PartyMonthPicker({ timezone, invalid, describedBy }: { timezone: string; invalid: boolean; describedBy?: string }) {
  const thisMonth = useThisMonth(timezone);
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const thisYear = thisMonth ? Number(thisMonth.slice(0, 4)) : null;
  const firstMonth = thisMonth ? Number(thisMonth.slice(5, 7)) : 1;
  const years = thisYear ? [thisYear, thisYear + 1, thisYear + 2] : [];
  // In the current year, only this month onward.
  const monthOptions = MONTHS.map((name, i) => ({ name, value: String(i + 1).padStart(2, "0"), n: i + 1 })).filter(
    (m) => !(year && Number(year) === thisYear && m.n < firstMonth),
  );
  const aria = invalid ? { "aria-invalid": true as const, "aria-describedby": describedBy } : {};

  return (
    <div className="row">
      <div className="field">
        <label htmlFor="h-month" className="sr-only">
          Month
        </label>
        <select id="h-month" name="partyMonthMonth" value={month} onChange={(e) => setMonth(e.target.value)} {...aria}>
          <option value="">Month</option>
          {monthOptions.map((m) => (
            <option key={m.value} value={m.value}>
              {m.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="h-year" className="sr-only">
          Year
        </label>
        <select
          id="h-year"
          name="partyMonthYear"
          value={year}
          onChange={(e) => {
            const y = e.target.value;
            setYear(y);
            // A month that has passed in the newly picked year is cleared, so it can't be sent.
            if (y && Number(y) === thisYear && month && Number(month) < firstMonth) setMonth("");
          }}
          {...aria}
        >
          <option value="">Year</option>
          {years.map((y) => (
            <option key={y} value={String(y)} disabled={y === thisYear && month !== "" && Number(month) < firstMonth}>
              {y}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function readParams(): Record<string, string> {
  const q = new URLSearchParams(window.location.search);
  const out: Record<string, string> = {};
  for (const k of UTM_KEYS) {
    const v = q.get(k);
    if (v) out[k] = v;
  }
  return out;
}

function WaitlistForm({ timezone }: { timezone: string }) {
  const kind = "host";
  const [state, action, pending] = useActionState<WaitlistState, FormData>(joinWaitlist, { status: "idle" });
  const [again, setAgain] = useState(0);
  const tracked = useRef<WaitlistState | null>(null);
  const done = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (state.status === "joined" && tracked.current !== state) {
      tracked.current = state;
      track("waitlist_submit", { kind: state.kind, source: state.source });
      done.current?.focus();
    }
  }, [state]);

  if (state.status === "joined" && again === 0) {
    return (
      <div className="done" role="status">
        <span className="tick">
          <span style={{ color: "#fff" }}>
            <Tick size={30} width={2.6} />
          </span>
        </span>
        <h3 tabIndex={-1} ref={done}>
          You&apos;re on the list.
        </h3>
        <p>
          We&apos;ll send your invite to try MastiPop. Know a parent planning a party? Share this page.
        </p>
        <button className="linkbtn" type="button" onClick={() => setAgain((n) => n + 1)}>
          Add another person
        </button>
      </div>
    );
  }

  const errors = state.status === "invalid" && again === 0 ? state.errors : {};
  const err = (name: string) =>
    errors[name]
      ? { "aria-invalid": true as const, "aria-describedby": `${kind}-${name}-err` }
      : {};
  const message = (name: string) =>
    errors[name] ? (
      <p className="err" id={`${kind}-${name}-err`}>
        {errors[name]}
      </p>
    ) : null;

  return (
    <form
      key={again}
      // Submitted by hand (not the form's action prop) so the browser doesn't clear what was
      // typed when we show an error: people fix the one field and send again.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        // Where they came from (QR code, social link), read from the page address at submit time.
        for (const [k, v] of Object.entries(readParams())) fd.set(k, v);
        setAgain(0);
        startTransition(() => action(fd));
      }}
      className="wl-form"
      aria-label="Join the waitlist"
      noValidate
    >
      <input type="hidden" name="kind" value={kind} />
      <div className="hp" aria-hidden="true">
        <label htmlFor={`${kind}-website`}>Leave this empty</label>
        <input type="text" id={`${kind}-website`} name="website" tabIndex={-1} autoComplete="off" />
      </div>

      <div className="row">
        <div className="field">
          <label htmlFor="h-name">Your name</label>
          <input type="text" id="h-name" name="name" autoComplete="name" placeholder="Priya Sharma" {...err("name")} />
          {message("name")}
        </div>
        <div className="field">
          <label htmlFor="h-email">Email</label>
          <input type="email" id="h-email" name="email" autoComplete="email" placeholder="you@example.com" {...err("email")} />
          {message("email")}
        </div>
      </div>
      <fieldset {...(errors.city ? { "aria-describedby": "host-city-err" } : {})}>
        <legend className="legend">Your city</legend>
        <div className="pick">
          {HOST_CITIES.map((c) => (
            <label key={c}>
              <input type="radio" name="city" value={c} />
              <span>{c}</span>
            </label>
          ))}
        </div>
        {message("city")}
      </fieldset>
      <div className="field">
        <label htmlFor="h-city-other">
          City, if Other <span className="opt">optional</span>
        </label>
        <input type="text" id="h-city-other" name="cityOther" placeholder="Pleasanton" />
      </div>
      <fieldset {...(errors.partyMonth ? { "aria-describedby": "host-partyMonth-err" } : {})}>
        <legend className="legend">
          When is the party? <span className="opt">optional</span>
        </legend>
        <PartyMonthPicker timezone={timezone} invalid={!!errors.partyMonth} describedBy="host-partyMonth-err" />
        {message("partyMonth")}
      </fieldset>
      <label className="check">
        <input type="checkbox" name="consentMarketing" defaultChecked />
        Send me updates about MastiPop
      </label>

      {state.status === "failed" && again === 0 ? (
        <p className="err" role="alert">
          Something went wrong on our side. Please try again in a minute.
        </p>
      ) : null}
      <button className="pill pill-pink submit" type="submit" disabled={pending}>
        Join the waitlist
      </button>
      <p className="fine">We&apos;ll only contact you about MastiPop.</p>
    </form>
  );
}
