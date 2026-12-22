"use server";
// Server actions for the host intake chat (/plan). Anyone can call a Server Action directly,
// so every input is checked here; the intake and its booking belong to the cookie's session.
import { estimateFor } from "@/server/estimate";
import { cookies, headers } from "next/headers";
import { config } from "@/config";
import { createHostSession, createResumeLink, hostFromSession, sendEmailCode, verifyEmailCode } from "@/auth/host";
import { FIELDS, type Brief, type Field } from "@/intake/fields";
import { logFunnel } from "@/intake/funnel";
import { answer, attachToHost, clearAnswer, completeIntake, getIntake, markEarlySave, startIntake, type IntakeState } from "@/intake/session";
import type { Step } from "@/intake/steps";
import { addInspiration, listInspiration, removeInspiration } from "@/intake/inspiration";
import { suggestThemes } from "@/intake/themes";
import { vendorMedia } from "@/server/vendor-onboarding";
import type { FoundVenue } from "@/intake/venues";
import { partyProgress, type Flag } from "@/package/progress";
import { bookings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { serverDb } from "@/server/db";
import { activityCardsFor, chatHistory, chatTurn, findVenuesFor, flagForOps, type ActivityCard, openingLine, recentVenues, recordMessage, type ChatMessage } from "@/server/intake-chat";
import { serverSenders } from "@/server/senders";
import { SITE_URL } from "@/site";
import { isTester, planningAllowed } from "@/server/tester";
import { systemClock } from "@/time";

const INTAKE_COOKIE = "mp_intake";
const HOST_COOKIE = "mp_host";

export interface PlanView {
  messages: ChatMessage[];
  step: Step;
  brief: Brief;
  hasEmail: boolean;
  venues: FoundVenue[];
  themes: { name: string; recommended: boolean; matched?: boolean }[];
  activities: ActivityCard[];
  gate: "none" | "email" | "code" | "done";
  gateEmail?: string;
  /** Local test builds only (never live): the code, shown on the page so testing doesn't need an inbox. */
  devCode?: string;
  error?: string;
  /** Step 6e: the family's pictures already added for this area. */
  photos: { id: string }[];
  /** Step 6h (principal model): code's rough estimate for this area; null when no pro can be priced yet. */
  estimate?: { estimateCents: number; middleCents: number } | null;
  /** The party's progress flags (bunting). */
  flags: Flag[];
  /** Founder reviews Mia's pick first (decisions 2026-12-10): the parent hears within this many hours. */
  reviewHours: number | null;
}

const deps = () => ({ db: serverDb(), clock: systemClock, config });
const cookieOpts = (days: number) => ({ httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: days * 86_400 });

async function sessionId(): Promise<string | null> {
  return (await cookies()).get(INTAKE_COOKIE)?.value ?? null;
}

async function view(state: IntakeState, extra: Partial<PlanView> = {}): Promise<PlanView> {
  const db = serverDb();
  const b = state.brief;
  let venues = extra.venues ?? [];
  if (!venues.length && (state.step.id === "1d" || state.step.id === "1c") && b.zip) venues = await recentVenues(db, b.zip);
  let themes = extra.themes ?? [];
  if (!themes.length && state.step.id === "4a" && (b.child || b.occasion === "baby_shower")) {
    themes = suggestThemes({ occasion: b.occasion ?? "birthday", age: b.child?.age_turning, loves: b.loves ?? [] });
  }
  let activities = extra.activities ?? [];
  if (!activities.length && state.step.id === "6c") activities = await activityCardsFor(db, state);
  const photos = state.step.widget === "inspiration" && state.step.area ? (await listInspiration(db, state.bookingId, state.step.area)).map((p) => ({ id: p.id })) : [];
  let estimate: PlanView["estimate"] = undefined;
  if (state.step.widget === "estimate" && state.step.area) {
    const e = await estimateFor(deps(), state.bookingId, state.step.area);
    estimate = e ? { estimateCents: e.estimateCents, middleCents: e.middleCents } : null;
  }
  const [bk] = await db.select({ state: bookings.state }).from(bookings).where(eq(bookings.id, state.bookingId));
  const flags = partyProgress(
    { started: Object.keys(b).length > 0, stepNumber: parseInt(state.step.id, 10) || 1, intakeCompleted: state.intakeCompleted, bookingState: bk?.state ?? "INTAKE" },
    config,
  );
  return {
    flags,
    messages: await chatHistory(db, state.sessionId),
    step: state.step,
    brief: b,
    hasEmail: state.hasEmail,
    venues,
    themes,
    activities,
    photos,
    ...(estimate !== undefined ? { estimate } : {}),
    gate: extra.gate ?? (state.intakeCompleted ? "done" : "none"),
    reviewHours: config.package_review.enabled ? config.package_review.host_promise_hours : null,
    ...extra,
  };
}

/** Server actions can be called directly, so each one checks the switch too, not just the page. */
async function closedGuard() {
  if (!(await planningAllowed())) throw new Error("Planning isn't open yet.");
}

function device(ua: string | null): "phone" | "desktop" {
  return /mobile|iphone|android/i.test(ua ?? "") ? "phone" : "desktop";
}

/** Open (or resume) the intake. `params` carries ?src= and utm tags from the address. */
export async function loadPlan(params: Record<string, string>): Promise<PlanView> {
  await closedGuard();
  const d = deps();
  const jar = await cookies();
  const hostId = await hostFromSession(d, jar.get(HOST_COOKIE)?.value);
  const utm: Record<string, string> = {};
  for (const k of ["src", "utm_source", "utm_medium", "utm_campaign"]) if (params[k]) utm[k] = String(params[k]).slice(0, 100);
  const source = utm.src ? (/^(ig|fb|wa|insta|social)/i.test(utm.src) ? "social" : "qr") : utm.utm_source ? "social" : hostId ? "waitlist_invite" : "direct";
  // ?new=1 starts a fresh plan (a second party, or a clean test run); otherwise resume this browser's plan.
  const fresh = params.new === "1";
  const s = await startIntake(d, { sessionId: fresh ? undefined : ((await sessionId()) ?? undefined), source, utm, device: device((await headers()).get("user-agent")), hostId: hostId ?? undefined, testRun: await isTester() });
  jar.set(INTAKE_COOKIE, s.sessionId, cookieOpts(config.privacy.anonymous_intake_retention_days));
  let state = await getIntake(d, s.sessionId);
  if (hostId && !state.hostId) {
    await attachToHost(d, { sessionId: s.sessionId, hostId });
    state = await getIntake(d, s.sessionId);
  }
  if (!s.resumed) await recordMessage(serverDb(), s.sessionId, "mia", openingLine(state));
  return view(state);
}

async function current(): Promise<IntakeState> {
  const id = await sessionId();
  if (!id) throw new Error("No intake in progress. Please reload the page.");
  return getIntake(deps(), id);
}

export async function sendMessage(text: string): Promise<PlanView> {
  await closedGuard();
  const clean = String(text ?? "").trim().slice(0, 1000);
  const state = await current();
  if (!clean) return view(state);
  try {
    const turn = await chatTurn(serverDb(), state.sessionId, clean);
    const themes = turn.toolResults.find((r) => r.name === "suggest_themes")?.result.themes as PlanView["themes"] | undefined;
    const venues = turn.toolResults.find((r) => r.name === "find_venues")?.result.venues as FoundVenue[] | undefined;
    return view(await current(), { themes: themes ?? [], venues: venues ?? [] });
  } catch (err) {
    console.error("intake chat turn failed", err);
    return view(state, { error: "Mia couldn't answer just now. Please try again in a moment." });
  }
}

export interface AnswerInput {
  field: string;
  value?: unknown;
  skip?: boolean;
}

/** A widget choice: saved by code, then Mia acknowledges it and asks the next question. */
export async function submitAnswers(answers: AnswerInput[], label: string): Promise<PlanView> {
  await closedGuard();
  const d = deps();
  const state = await current();
  for (const a of answers.slice(0, 8)) {
    const r = await answer(d, { sessionId: state.sessionId, field: String(a.field), value: a.value, skip: Boolean(a.skip) });
    if (!r.ok) return view(await current(), { error: r.reason });
  }
  const ranked = answers.find((a) => a.field === "activities")?.value as { ranked?: { name: string; source: string }[] } | undefined;
  const toSource = (ranked?.ranked ?? []).map((r, i) => ({ ...r, rank: i + 1 })).filter((r) => r.source !== "list");
  if (toSource.length) {
    // An idea that isn't on the activity list: the founder finds a vendor for it.
    await flagForOps(serverDb(), state.bookingId, "activity_to_source", toSource.map((r) => `#${r.rank} ${r.name} (${r.source === "mia" ? "Mia's idea" : "parent's idea"})`).join("; "));
  }
  return afterSave(String(label ?? "").slice(0, 300));
}

async function afterSave(label: string): Promise<PlanView> {
  const db = serverDb();
  let state = await current();
  await recordMessage(db, state.sessionId, "me", label);

  if (state.step.id === "1c") {
    const found = await findVenuesFor(db, state);
    const text = found.venues.length
      ? `Here are a few places near ${state.brief.zip}. Check the details with each venue. Pick the one you'd go for if it's free, and I'll plan around it. You can confirm once it's booked.${found.coveredBackupNeeded ? " I've included a covered option in case it rains." : ""}`
      : `I couldn't find enough places near ${state.brief.zip} just now, so I've asked the MastiPop team to send you options. Let's keep planning meanwhile.`;
    await recordMessage(db, state.sessionId, "mia", text);
    state = await current();
    return view(state, { venues: found.venues });
  }

  if (state.step.id === "4a" && state.brief.occasion === "baby_shower") {
    const themes = suggestThemes({ occasion: "baby_shower", loves: state.brief.loves ?? [] });
    await logFunnel(db, { sessionId: state.sessionId, bookingId: state.bookingId, event: "theme_ideas_shown", step: "4a", props: { count: themes.length }, source: "server" });
    await recordMessage(db, state.sessionId, "mia", state.step.question);
    return view(state, { themes });
  }

  if (state.step.id === "4a" && state.brief.child) {
    const themes = suggestThemes({ occasion: state.brief.occasion ?? "birthday", age: state.brief.child.age_turning, loves: state.brief.loves ?? [] });
    await logFunnel(db, { sessionId: state.sessionId, bookingId: state.bookingId, event: "theme_ideas_shown", step: "4a", props: { count: themes.length }, source: "server" });
    const matched = themes.some((t) => t.matched);
    if (!matched && (state.brief.loves ?? []).length) {
      // Tell the founder which interest has no theme yet, so the list in config/themes.json can grow.
      await flagForOps(db, state.bookingId, "theme_no_match", `No theme on the list matches: ${(state.brief.loves ?? []).join(", ")} (age ${state.brief.child.age_turning ?? "?"})`);
    }
    await recordMessage(
      db,
      state.sessionId,
      "mia",
      matched
        ? "Here are a few themes that fit. The one marked is my pick, but choose whatever feels right, or tell me your own."
        : (state.brief.loves ?? []).length
          ? "I don't have a ready theme for that yet. Here are some popular ones for this age, or tell me your own idea and I'll plan around it."
          : "Here are some popular themes for this age. Choose one, or tell me your own idea.",
    );
    return view(state, { themes });
  }

  if (state.step.id === "6c") {
    const activities = await activityCardsFor(db, state);
    await logFunnel(db, { sessionId: state.sessionId, bookingId: state.bookingId, event: "activity_ideas_shown", step: "6c", props: { count: activities.length }, source: "server" });
    const theme = state.brief.theme ? ` The first one fits ${state.brief.theme}, and most can be made to match it.` : "";
    await recordMessage(db, state.sessionId, "mia", `Here are a few activity ideas.${theme} Tap them in the order you like best. Your first choice is what I'll line up, and the next is our backup.`);
    return view(await current(), { activities });
  }

  if (state.step.id === "13") {
    await recordMessage(
      db,
      state.sessionId,
      "mia",
      "Here's everything I have. Check it over and change anything. Once you confirm, I'll check with our pros on your date: who's free, and whether they can make it just as it is or with small changes. When I come back to you within 48 hours, I'll share past work from the pros who are free and keen, so you can feel good and excited about it. I'll work with them on everything you need and come back to you with any questions.",
    );
    return view(state);
  }

  try {
    // Mia acknowledges the choice and asks the next question (the value is already saved).
    await chatTurn(db, state.sessionId, label, { recordUser: false });
  } catch (err) {
    console.error("intake chat turn failed", err);
    await recordMessage(db, state.sessionId, "mia", state.step.question);
  }
  return view(await current());
}

export async function pickVenue(venue: FoundVenue, booked: boolean): Promise<PlanView> {
  await closedGuard();
  const d = deps();
  const state = await current();
  const pick = { name: String(venue.name).slice(0, 200), source_url: String(venue.source_url) };
  const r = await answer(d, { sessionId: state.sessionId, field: "venue_pick", value: pick });
  if (!r.ok) return view(state, { error: r.reason });
  if (booked) {
    await answer(d, { sessionId: state.sessionId, field: "venue_status", value: "booked" });
    await answer(d, { sessionId: state.sessionId, field: "venue", value: { address: [venue.name, venue.area].filter(Boolean).join(", ").slice(0, 300) } });
  }
  await logFunnel(serverDb(), { sessionId: state.sessionId, bookingId: state.bookingId, event: booked ? "venue_booked" : "venue_tentative", step: state.step.id, props: {}, source: "server" });
  return afterSave(booked ? `I booked ${pick.name}.` : `I'm leaning towards ${pick.name}.`);
}

export async function clearField(field: string): Promise<PlanView> {
  await closedGuard();
  const state = await current();
  if (!(FIELDS as string[]).includes(field) || state.intakeCompleted) return view(state);
  await clearAnswer(deps(), state.sessionId, field as Field);
  return view(await current());
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function earlySave(email: string | null): Promise<PlanView> {
  await closedGuard();
  const d = deps();
  const state = await current();
  if (email === null) {
    await markEarlySave(d, state.sessionId, "skipped");
    return afterSave("Not now.");
  }
  const clean = String(email).trim().toLowerCase();
  if (!EMAIL.test(clean)) return view(state, { error: "Please check your email. It should look like name@example.com." });
  const { token } = await createResumeLink(d, { email: clean, intakeSessionId: state.sessionId });
  try {
    await serverSenders(serverDb()).email({
      to: clean,
      template: "intake_resume",
      subject: "Your party plan with Mia",
      body: `Here's your link to pick up your party plan with Mia where you left off:\n\n${SITE_URL}/plan/r/${token}\n\nIt works once, for ${config.auth.host_invite_link_ttl_days} days.\n\nMia, from MastiPop`,
    });
  } catch (err) {
    console.error("resume email failed", err);
  }
  await markEarlySave(d, state.sessionId, "accepted");
  return afterSave("Email me a link.");
}

// ---------- the email gate before the package ----------

export async function startGate(): Promise<PlanView> {
  await closedGuard();
  const state = await current();
  if (state.hasEmail) return finishGate(state);
  await logFunnel(serverDb(), { sessionId: state.sessionId, bookingId: state.bookingId, event: "package_gate_shown", step: "13", props: {}, source: "server" });
  await recordMessage(serverDb(), state.sessionId, "mia", "Where should I send your package so you don't lose it?");
  return view(state, { gate: "email" });
}

export async function sendGateCode(email: string): Promise<PlanView> {
  await closedGuard();
  const state = await current();
  const clean = String(email ?? "").trim().toLowerCase();
  if (!EMAIL.test(clean)) return view(state, { gate: "email", error: "Please check your email. It should look like name@example.com." });
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const senders = serverSenders(serverDb());
  let devCode: string | undefined;
  const showCode = process.env.NODE_ENV === "development" && process.env.SEND_MODE !== "live";
  const send = showCode
    ? { ...senders, email: async (m: Parameters<typeof senders.email>[0]) => { devCode = m.subject?.match(/\b\d{6}\b/)?.[0]; await senders.email(m); } }
    : senders;
  const r = await sendEmailCode({ ...deps(), send }, { email: clean, ip });
  if (r.status === "rate_limited") return view(state, { gate: "email", gateEmail: clean, error: "Too many codes in the last hour. Please try again later." });
  if (r.status === "locked") return view(state, { gate: "email", gateEmail: clean, error: `Too many tries. Please wait ${r.minutes} minutes and try again.` });
  return view(state, { gate: "code", gateEmail: clean, ...(devCode ? { devCode } : {}) });
}

export async function verifyGateCode(email: string, code: string): Promise<PlanView> {
  await closedGuard();
  const d = deps();
  const state = await current();
  const r = await verifyEmailCode({ ...d, send: serverSenders(serverDb()) }, { email: String(email), code: String(code).slice(0, 10) });
  if (r.status === "invalid") return view(state, { gate: "code", gateEmail: email, error: "That code didn't match. Check the latest email and try again." });
  if (r.status === "expired") return view(state, { gate: "email", gateEmail: email, error: "That code has expired. I'll send a new one." });
  if (r.status === "locked") return view(state, { gate: "code", gateEmail: email, error: `Too many tries. Please wait ${r.minutes} minutes and try again.` });
  await attachToHost(d, { sessionId: state.sessionId, hostId: r.hostId });
  const session = await createHostSession(d, r.hostId);
  (await cookies()).set(HOST_COOKIE, session.token, cookieOpts(config.auth.host_session_days));
  await logFunnel(serverDb(), { sessionId: state.sessionId, bookingId: state.bookingId, hostId: r.hostId, event: "package_gate_verified", step: "13", props: {}, source: "server" });
  return finishGate(await getIntake(d, state.sessionId));
}

async function finishGate(state: IntakeState): Promise<PlanView> {
  await completeIntake(deps(), state.sessionId);
  const r = config.package_review;
  await recordMessage(
    serverDb(),
    state.sessionId,
    "mia",
    r.enabled
      ? `Thank you. I've picked your pros from real price lists, and our team is checking each one for your party. We'll email your package within ${r.host_promise_hours} hours.`
      : "Thank you. Your package is ready, built from real price lists from our pros. Have a look, and change anything you like.",
  );
  return view(await getIntake(deps(), state.sessionId), { gate: "done" });
}

/** Step 6e: one picture per call (the phone shrinks it first). Only while the chat is open. */
export async function addInspirationPhoto(area: string, form: FormData): Promise<{ ok: true; photos: { id: string }[] } | { ok: false; reason: string }> {
  await closedGuard();
  if (area !== "decor" && area !== "cake") return { ok: false, reason: "Unknown area." };
  const state = await current();
  if (state.intakeCompleted) return { ok: false, reason: "Your details are already with Mia. Reply to her email to send more pictures." };
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return { ok: false, reason: "Please choose a picture." };
  const r = await addInspiration({ db: serverDb(), media: vendorMedia(), config }, state.bookingId, area, new Uint8Array(await file.arrayBuffer()));
  if (!r.ok) return r;
  await logFunnel(serverDb(), { sessionId: state.sessionId, bookingId: state.bookingId, event: "photo_upload", step: "6e", props: { area }, source: "server" });
  return { ok: true, photos: (await listInspiration(serverDb(), state.bookingId, area)).map((p) => ({ id: p.id })) };
}

export async function removeInspirationPhoto(area: string, id: string): Promise<{ id: string }[]> {
  await closedGuard();
  if ((area !== "decor" && area !== "cake") || !/^[0-9a-f-]{36}$/.test(String(id))) return [];
  const state = await current();
  if (!state.intakeCompleted) await removeInspiration(serverDb(), state.bookingId, id);
  return (await listInspiration(serverDb(), state.bookingId, area)).map((p) => ({ id: p.id }));
}
