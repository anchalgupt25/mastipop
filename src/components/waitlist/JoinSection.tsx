"use client";
// Parent and vendor waitlist forms (docs/flows/01-waitlist-site.md § Forms).
// Deep-linkable with #host and #pro (old #vendor links still work), so QR codes and the hero buttons open the right form.
import { startTransition, useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { joinWaitlist, type WaitlistState } from "@/app/actions";
import { track } from "@/analytics/client";
import { HOST_CITIES, VENDOR_CATEGORIES } from "@/waitlist/options";
import { detectSource, UTM_KEYS } from "@/waitlist/source";
import { Tick } from "./Icons";

type Kind = "host" | "vendor";

const COPY = {
  host: { kicker: "Early access", title: "Be the first to plan with Mia.", text: "We're inviting a small group of families first. Join for a free early invite." },
  vendor: { kicker: "For MastiPop Pros", title: "Grow your party business.", text: "Register now and we'll text you when sign-up for MastiPop Pros opens." },
};

const PERKS = {
  host: ["Free early access", "Packages built around your child and budget", "You pay what pros charge. No MastiPop fees for you."],
  vendor: ["Families ready to book", "Profile set up from your Instagram or rate card", "Free to join"],
};

export function JoinSection({ timezone }: { timezone: string }) {
  const [kind, setKind] = useState<Kind>("host");
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    track("waitlist_view", { source: detectSource(readParams()) });
    const fromHash = () => {
      const h = window.location.hash.slice(1);
      // #pro is the address on the page; #vendor is the old one, kept so shared links and QR codes still work.
      const k = h === "host" ? "host" : h === "pro" || h === "vendor" ? "vendor" : null;
      if (k) {
        setKind(k);
        section.current?.scrollIntoView({ block: "start" });
      }
    };
    // Hero and nav buttons are plain #host / #pro links, so they work without JavaScript too.
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href="#host"], a[href="#pro"]');
      if (a) track("waitlist_cta_click", { kind: a.getAttribute("href") === "#host" ? "host" : "vendor" });
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", fromHash);
      document.removeEventListener("click", onClick);
    };
  }, []);

  const copy = COPY[kind];
  return (
    <section id="join" className="wrap join-wrap" ref={section} aria-labelledby="join-title">
      <div className="join">
        <div className="join-side">
          <span className="kicker">{copy.kicker}</span>
          <h2 id="join-title">{copy.title}</h2>
          <p>{copy.text}</p>
          <ul className="perks">
            {PERKS[kind].map((p) => (
              <li key={p}>
                <Tick size={18} />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div className="seg" role="tablist" aria-label="Who are you?">
            {(["host", "vendor"] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                id={`tab-${k}`}
                aria-controls={`panel-${k}`}
                aria-selected={kind === k}
                tabIndex={kind === k ? 0 : -1}
                onClick={() => setKind(k)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                    const next = k === "host" ? "vendor" : "host";
                    setKind(next);
                    document.getElementById(`tab-${next}`)?.focus();
                  }
                }}
              >
                {k === "host" ? "I'm planning a party" : "I'm a party pro"}
              </button>
            ))}
          </div>
          <div id="panel-host" role="tabpanel" aria-labelledby="tab-host" hidden={kind !== "host"}>
            <WaitlistForm kind="host" timezone={timezone} />
          </div>
          <div id="panel-vendor" role="tabpanel" aria-labelledby="tab-vendor" hidden={kind !== "vendor"}>
            <WaitlistForm kind="vendor" timezone={timezone} />
          </div>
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

function WaitlistForm({ kind, timezone }: { kind: Kind; timezone: string }) {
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
        <span className="tick" style={kind === "vendor" ? { background: "var(--ink)" } : undefined}>
          <span style={{ color: "#fff" }}>
            <Tick size={30} width={2.6} />
          </span>
        </span>
        <h3 tabIndex={-1} ref={done}>
          {kind === "host" ? "You're on the list." : "Thanks!"}
        </h3>
        <p>
          {kind === "host"
            ? "We'll send your invite to try MastiPop. Know a parent planning a party? Share this page."
            : "We'll text you when sign-up for MastiPop Pros opens. Know another party pro? Share this page."}
        </p>
        <button className="linkbtn" type="button" onClick={() => setAgain((n) => n + 1)}>
          {kind === "host" ? "Add another person" : "Add another pro"}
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
      noValidate
    >
      <input type="hidden" name="kind" value={kind} />
      <div className="hp" aria-hidden="true">
        <label htmlFor={`${kind}-website`}>Leave this empty</label>
        <input type="text" id={`${kind}-website`} name="website" tabIndex={-1} autoComplete="off" />
      </div>

      {kind === "host" ? (
        <>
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
        </>
      ) : (
        <>
          <div className="row">
            <div className="field">
              <label htmlFor="v-name">Your name</label>
              <input type="text" id="v-name" name="name" autoComplete="name" placeholder="Your full name" {...err("name")} />
              {message("name")}
            </div>
            <div className="field">
              <label htmlFor="v-biz">
                Business name <span className="opt">optional</span>
              </label>
              <input type="text" id="v-biz" name="businessName" autoComplete="organization" placeholder="Business name" />
            </div>
          </div>
          <div className="row">
            <div className="field">
              <label htmlFor="v-email">Email</label>
              <input type="email" id="v-email" name="email" autoComplete="email" placeholder="you@business.com" {...err("email")} />
              {message("email")}
            </div>
            <div className="field">
              <label htmlFor="v-phone">Phone</label>
              <input type="tel" id="v-phone" name="phone" autoComplete="tel" placeholder="(408) 555-0199" {...err("phone")} />
              {message("phone")}
            </div>
          </div>
          <fieldset {...(errors.categories ? { "aria-describedby": "vendor-categories-err" } : {})}>
            <legend className="legend">What do you do?</legend>
            <div className="pick">
              {VENDOR_CATEGORIES.map((c) => (
                <label key={c}>
                  <input type="checkbox" name="categories" value={c} />
                  <span>{c}</span>
                </label>
              ))}
            </div>
            {message("categories")}
          </fieldset>
          <div className="field">
            <label htmlFor="v-link">
              Instagram or website <span className="opt">optional</span>
            </label>
            <input type="text" id="v-link" name="link" placeholder="@yourbusiness" />
          </div>
        </>
      )}

      {state.status === "failed" && again === 0 ? (
        <p className="err" role="alert">
          Something went wrong on our side. Please try again in a minute.
        </p>
      ) : null}
      <button className={`pill ${kind === "host" ? "pill-pink" : "pill-ink"} submit`} type="submit" disabled={pending}>
        {kind === "host" ? "Join the waitlist" : "Register my interest"}
      </button>
      <p className="fine">{kind === "host" ? "We'll only contact you about MastiPop." : "Free to join."}</p>
    </form>
  );
}
