"use client";
// My calendar (flow 11): tap a day to mark it busy (all day or a part of it), see days Google Calendar
// shows as busy and the days of MastiPop jobs; connect Google; get a private link to the jobs feed.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  calendarPage,
  disconnectGoogleAction,
  newFeedAction,
  setBusyAction,
  stopFeedAction,
  syncGoogleAction,
  type CalendarPage,
} from "@/app/pro/calendar/actions";

const PARTS = [
  { key: "morning", label: "Morning" },
  { key: "afternoon", label: "Afternoon" },
  { key: "evening", label: "Evening" },
] as const;
const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const GOOGLE_RESULT: Record<string, { text: string; error: boolean }> = {
  connected: { text: "Google Calendar is connected. We read only when you're busy, never what's on.", error: false },
  cancelled: { text: "Google Calendar wasn't connected. You can try again any time.", error: false },
  scope: { text: "Google didn't share your busy times. Please try again and tick the box to allow it.", error: true },
  off: { text: "Connecting Google Calendar isn't switched on yet. Mark your busy days here for now.", error: true },
  error: { text: "Google Calendar didn't connect. Please try again.", error: true },
};

function partsWords(parts: readonly string[]): string {
  if (parts.length === 3) return "busy all day";
  if (!parts.length) return "free";
  const names = PARTS.filter((p) => parts.includes(p.key)).map((p) => `the ${p.key}`);
  return `busy in ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`}`;
}

const dayLong = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

function months(from: string, to: string): { title: string; cells: (string | null)[] }[] {
  const out: { title: string; cells: (string | null)[] }[] = [];
  let [y, m] = from.split("-").map(Number);
  for (;;) {
    const first = `${y}-${String(m).padStart(2, "0")}-01`;
    if (first > to) break;
    const start = new Date(Date.UTC(y, m - 1, 1));
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells: (string | null)[] = Array(start.getUTCDay()).fill(null);
    for (let d = 1; d <= days; d++) cells.push(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    out.push({ title: start.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }), cells });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export function ProCalendar() {
  const [page, setPage] = useState<CalendarPage | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [parts, setParts] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // Back from Google: say how it went (the page shows only after it loads, so this never differs from the server's).
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(() => {
    if (typeof window === "undefined") return null;
    return GOOGLE_RESULT[new URLSearchParams(window.location.search).get("google") ?? ""] ?? null;
  });
  const [feedUrl, setFeedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("google")) window.history.replaceState(null, "", "/pro/calendar");
    calendarPage().then(setPage);
  }, []);

  const byDay = useMemo(() => new Map((page?.days ?? []).map((d) => [d.day, d])), [page]);
  const jobsByDay = useMemo(() => {
    const m = new Map<string, NonNullable<CalendarPage>["jobs"]>();
    for (const j of page?.jobs ?? []) m.set(j.date, [...(m.get(j.date) ?? []), j]);
    return m;
  }, [page]);

  if (!page)
    return (
      <main className="plan-main">
        <p className="plan-loading" role="status">
          Loading your calendar…
        </p>
      </main>
    );

  if (!page.signedIn)
    return (
      <main className="plan-main stack">
        <h1 className="panel-title">Calendar</h1>
        <p>Sign in to mark the days you&apos;re busy.</p>
        <Link href="/pro/signin" className="primary">
          Sign in
        </Link>
      </main>
    );

  const pick = (d: string) => {
    setPicked(d);
    setParts(byDay.get(d)?.mine ?? []);
    setMessage(null);
  };

  async function save(next: string[]) {
    if (!picked) return;
    setBusy(true);
    const r = await setBusyAction(picked, next);
    setBusy(false);
    if (!r.ok) return setMessage({ text: r.reason, error: true });
    setPage(r.page);
    setParts(next);
    setMessage({ text: `${dayLong(picked)}: ${next.length ? partsWords(next) : "free"}. Saved.`, error: false });
  }

  async function run<T extends { page: CalendarPage }>(p: Promise<T>, after?: (r: T) => void) {
    setBusy(true);
    const r = await p;
    setBusy(false);
    setPage(r.page);
    after?.(r);
  }

  const pickedDay = picked ? byDay.get(picked) : undefined;
  const pickedJobs = picked ? (jobsByDay.get(picked) ?? []) : [];

  return (
    <main className="plan-main stack profile-page">
      <h1 className="panel-title">Calendar</h1>
      <p className="fine">Tap a day you can&apos;t work. We only ask you about parties on days you&apos;re free.</p>
      {message && (
        <p className={message.error ? "plan-error" : "fine"} role={message.error ? "alert" : "status"}>
          {message.text}
        </p>
      )}

      <ul className="cal-key fine" aria-label="What the marks mean">
        <li>
          <span className="cal-dot mine" aria-hidden="true" /> You marked busy
        </li>
        <li>
          <span className="cal-dot google" aria-hidden="true" /> Busy in Google Calendar
        </li>
        <li>
          <span className="cal-dot job" aria-hidden="true" /> MastiPop job
        </li>
      </ul>

      {months(page.today, page.until).map((mo) => (
        <section key={mo.title} className="plan-widget stack" aria-label={mo.title}>
          <h2 className="panel-title">{mo.title}</h2>
          <div className="cal-grid" role="presentation">
            {WEEK.map((w) => (
              <span key={w} className="cal-head" aria-hidden="true">
                {w.slice(0, 2)}
              </span>
            ))}
            {mo.cells.map((d, i) => {
              if (!d) return <span key={`e${i}`} aria-hidden="true" />;
              const past = d < page.today;
              const day = byDay.get(d);
              const job = jobsByDay.get(d);
              const words = [
                day?.mine.length ? `you marked ${partsWords(day.mine)}` : null,
                day?.google.length ? `Google shows ${partsWords(day.google)}` : null,
                job?.length ? `MastiPop job: ${job.map((j) => j.status).join(", ")}` : null,
              ].filter(Boolean);
              return (
                <button
                  key={d}
                  type="button"
                  className={`cal-day${d === picked ? " picked" : ""}${day?.mine.length === 3 ? " allday" : ""}`}
                  disabled={past || busy}
                  aria-pressed={d === picked}
                  aria-label={`${dayLong(d)}: ${words.length ? words.join("; ") : "free"}`}
                  onClick={() => pick(d)}
                >
                  <span>{Number(d.slice(8))}</span>
                  <span className="cal-marks" aria-hidden="true">
                    {day?.mine.length ? <span className="cal-dot mine" /> : null}
                    {day?.google.length ? <span className="cal-dot google" /> : null}
                    {job?.length ? <span className="cal-dot job" /> : null}
                  </span>
                </button>
              );
            })}
          </div>
          {picked && picked.slice(0, 7) === mo.cells.find(Boolean)?.slice(0, 7) && (
            <fieldset className="stack cal-edit" disabled={busy}>
              <legend className="pkg-name">{dayLong(picked)}</legend>
              {pickedJobs.map((j, k) => (
                <p key={k} className="fine">
                  MastiPop job: {j.what ?? "a party"} · {j.status}
                </p>
              ))}
              {pickedDay?.google.length ? <p className="fine">Google Calendar shows you {partsWords(pickedDay.google)}.</p> : null}
              <p className="fine">When are you busy?</p>
              <div className="cal-parts">
                {PARTS.map((p) => (
                  <label key={p.key} className="chip-check">
                    <input type="checkbox" checked={parts.includes(p.key)} onChange={(e) => setParts(e.target.checked ? [...parts, p.key] : parts.filter((x) => x !== p.key))} /> {p.label}
                  </label>
                ))}
              </div>
              <div className="cal-actions">
                <button type="button" className="primary" onClick={() => save(parts)}>
                  Save
                </button>
                <button type="button" onClick={() => save(PARTS.map((p) => p.key))}>
                  Busy all day
                </button>
                <button type="button" className="linkish" onClick={() => save([])}>
                  I&apos;m free
                </button>
              </div>
            </fieldset>
          )}
        </section>
      ))}

      <section className="plan-widget stack" aria-labelledby="google-title">
        <h2 id="google-title" className="panel-title">
          Google Calendar
        </h2>
        {page.google.connected ? (
          <>
            <p>
              <span className="badge ok">Connected</span> We read only when you&apos;re busy, never what&apos;s on, and check again every day.
            </p>
            {page.google.syncedText && <p className="fine">Last read: {page.google.syncedText}.</p>}
            {page.google.problem && <p className="fine">Google didn&apos;t answer last time. We&apos;ll try again.</p>}
            <div className="cal-actions">
              <button type="button" disabled={busy} onClick={() => run(syncGoogleAction(), (r) => setMessage({ text: r.message, error: !r.ok }))}>
                Check Google now
              </button>
              <button type="button" className="linkish" disabled={busy} onClick={() => run(disconnectGoogleAction(), (r) => setMessage({ text: r.message, error: false }))}>
                Disconnect Google Calendar
              </button>
            </div>
          </>
        ) : page.google.available ? (
          <>
            <p className="fine">Connect it and the days you&apos;re busy there count here too. We see only busy or free: no event names, places or guests.</p>
            <a href="/pro/calendar/google/start" className="primary">
              Connect Google Calendar
            </a>
          </>
        ) : (
          <p className="fine">Connecting Google Calendar is coming soon. Mark your busy days above for now.</p>
        )}
      </section>

      <section className="plan-widget stack" aria-labelledby="feed-title">
        <h2 id="feed-title" className="panel-title">
          Add your MastiPop jobs to your calendar
        </h2>
        <p className="fine">A private link your phone&apos;s calendar can follow. New jobs show up there on their own. Keep the link to yourself.</p>
        {feedUrl ? (
          <>
            <label className="stack">
              <span className="fine">Your link</span>
              <input readOnly value={feedUrl} onFocus={(e) => e.currentTarget.select()} />
            </label>
            <div className="cal-actions">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard?.writeText(feedUrl);
                  setCopied(true);
                }}
              >
                {copied ? "Copied" : "Copy link"}
              </button>
              <a className="linkish" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(feedUrl.replace(/^https?:/, "webcal:"))}`} target="_blank" rel="noreferrer noopener">
                Add to Google Calendar
              </a>
              <a className="linkish" href={feedUrl.replace(/^https?:/, "webcal:")}>
                Add to Apple Calendar
              </a>
            </div>
          </>
        ) : page.feed.on ? (
          <p className="fine">Your link is on. For safety we show it only once; make a new link if you need it again (the old one stops).</p>
        ) : null}
        <div className="cal-actions">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(newFeedAction(), (r) => {
                if (r.url) setFeedUrl(r.url);
                setCopied(false);
              })
            }
          >
            {page.feed.on || feedUrl ? "Make a new link" : "Make my link"}
          </button>
          {(page.feed.on || feedUrl) && (
            <button
              type="button"
              className="linkish"
              disabled={busy}
              onClick={() =>
                run(stopFeedAction(), () => {
                  setFeedUrl(null);
                  setMessage({ text: "Your link is stopped. Calendars following it no longer get updates.", error: false });
                })
              }
            >
              Stop the link
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
