import "server-only";
// The host intake chat on the server: history in `messages`, Mia's tools bound to the intake,
// and which Mia runs (the real one, or the scripted one for tests and previews).
import { and, desc, eq, sql } from "drizzle-orm";
import { config } from "@/config";
import type { Database } from "@/db";
import { messages, opsFlags, venues } from "@/db/schema";
import { DbModelLog, type ModelProvider } from "@/mia";
import { AnthropicProvider } from "@/mia/anthropic";
import { ScriptedHostMia } from "@/mia/host/scripted";
import { runHostTurn, type HostToolHandlers } from "@/mia/host/turn";
import type { Brief } from "@/intake/fields";
import { logFunnel } from "@/intake/funnel";
import { answer, getIntake, markVenueOptionsShown, rememberMiaActivityIdea, type IntakeState } from "@/intake/session";
import { suggestActivities } from "@/intake/activities";
import { miaActivityIdea } from "@/intake/activity-idea";
import { suggestThemes } from "@/intake/themes";
import { searchVenues } from "@/intake/venue-search";
import type { FoundVenue } from "@/intake/venues";
import { systemClock } from "@/time";

export type ChatMessage = { from: "mia" | "me"; text: string };

let provider: ModelProvider | undefined;
/** MIA_PROVIDER=scripted for tests and previews; otherwise the real Mia, which needs ANTHROPIC_API_KEY. */
export function miaProvider(): ModelProvider {
  if (provider) return provider;
  provider = process.env.MIA_PROVIDER === "scripted" ? new ScriptedHostMia() : new AnthropicProvider();
  return provider;
}

const thread = (sessionId: string) => `host:${sessionId}`;

export async function chatHistory(db: Database, sessionId: string, limit = 40): Promise<ChatMessage[]> {
  const rows = await db
    .select({ direction: messages.direction, body: messages.body })
    .from(messages)
    .where(eq(messages.thread, thread(sessionId)))
    .orderBy(desc(messages.createdAt))
    .limit(limit);
  return rows.reverse().map((r) => ({ from: r.direction === "out" ? "mia" : "me", text: r.body }));
}

export async function recordMessage(db: Database, sessionId: string, from: "mia" | "me", text: string) {
  await db.insert(messages).values({ thread: thread(sessionId), direction: from === "mia" ? "out" : "in", channel: "web", body: text, mode: "log" });
}

export async function flagForOps(db: Database, bookingId: string, kind: string, note: string) {
  await db.insert(opsFlags).values({ kind, entity: "booking", entityId: bookingId, note: note.slice(0, 500) });
}

/** Venues found earlier for this ZIP, so the cards survive a page reload. */
export async function recentVenues(db: Database, zip: string): Promise<FoundVenue[]> {
  const rows = await db
    .select()
    .from(venues)
    .where(and(eq(venues.zip, zip), eq(venues.source, "web"), sql`${venues.foundAt} > now() - interval '14 days'`))
    .orderBy(desc(venues.foundAt))
    .limit(5);
  return rows.map((v) => ({
    name: v.name,
    type: v.type ?? undefined,
    area: v.area ?? undefined,
    phone: v.phone ?? undefined,
    booking_link: v.bookingLink ?? undefined,
    indoor_outdoor: (v.indoorOutdoor as FoundVenue["indoor_outdoor"]) ?? undefined,
    notes: v.notes ?? undefined,
    source_url: v.sourceUrl ?? "",
  }));
}

export async function findVenuesFor(db: Database, state: IntakeState) {
  const b = state.brief;
  const guests = (b.kids ?? 0) + (b.adults ?? 0) || 30;
  const result = await searchVenues(
    { provider: miaProvider(), log: new DbModelLog(db), db, clock: systemClock },
    {
      zip: b.zip ?? "",
      occasion: b.occasion ?? "birthday",
      indoor_outdoor: b.venue_prefs?.indoor_outdoor ?? "either",
      guests,
      time_of_day: b.time_of_day ?? "afternoon",
      date: b.date,
    },
  );
  await markVenueOptionsShown({ db, clock: systemClock, config }, state.sessionId);
  await logFunnel(db, { sessionId: state.sessionId, bookingId: state.bookingId, event: "venue_help_shown", step: "1c", props: { count: result.venues.length }, source: "server" });
  if (result.venues.length < 3) await flagForOps(db, state.bookingId, "venue_search_thin", `Found ${result.venues.length} venues near ${b.zip}`);
  return result;
}

function handlersFor(db: Database, state: IntakeState): HostToolHandlers {
  const deps = { db, clock: systemClock, config };
  return {
    save_answer: async ({ field, value, skip }) => {
      const r = await answer(deps, { sessionId: state.sessionId, field, value, skip });
      return r.ok
        ? { ok: true, next_step: { id: r.step.id, fields: r.step.fields, question: r.step.question } }
        : { ok: false, reason: r.reason, current_step: { id: r.step.id, fields: r.step.fields, question: r.step.question } };
    },
    suggest_themes: async ({ occasion, age, loves }) => {
      await logFunnel(db, { sessionId: state.sessionId, bookingId: state.bookingId, event: "theme_ideas_shown", step: "4a", props: {}, source: "server" });
      return { themes: suggestThemes({ occasion, age: age ?? undefined, loves }) };
    },
    find_venues: async () => {
      const fresh = await getIntake(deps, state.sessionId);
      return { ...(await findVenuesFor(db, fresh)) };
    },
    get_package_estimate: async () => ({
      available: false,
      message: "Prices come with the package, built from real price lists from our pros. I'll show you the full price there.",
    }),
    escalate_to_ops: async ({ reason, summary }) => {
      await flagForOps(db, state.bookingId, "mia_escalation", `${reason}: ${summary ?? ""}`);
      return { ok: true };
    },
  };
}

/** One message from the host (typed, or a widget choice described in words) and Mia's reply. */
export async function chatTurn(db: Database, sessionId: string, userText: string, opts: { recordUser?: boolean } = {}) {
  const deps = { db, clock: systemClock, config };
  const state = await getIntake(deps, sessionId);
  const history = (await chatHistory(db, sessionId, 20)).map((m) => ({ role: m.from === "mia" ? ("assistant" as const) : ("user" as const), content: m.text }));
  if (opts.recordUser !== false) await recordMessage(db, sessionId, "me", userText);

  const result = await runHostTurn(
    { provider: miaProvider(), log: new DbModelLog(db) },
    {
      brief: state.brief as Record<string, unknown>,
      step: state.step,
      hostName: state.hostName,
      history,
      userText,
      tools: handlersFor(db, state),
    },
  );
  await recordMessage(db, sessionId, "mia", result.reply);
  return result;
}

export function openingLine(state: { hostName: string | null; brief: Brief }): string {
  const hi = state.hostName ? `Hi ${state.hostName.split(/\s+/)[0]}, I'm Mia.` : "Hi, I'm Mia.";
  return `${hi} I'll help you plan the party, one question at a time, and then put together one package from vetted local pros. First: is your venue booked?`;
}

export interface ActivityCard {
  id?: string;
  name: string;
  description: string;
  themeable?: boolean;
  fit: "theme" | "general" | "mia";
}

/** Step 6c: 3 activities from the list plus Mia's own idea (asked once, then kept in the brief). */
export async function activityCardsFor(db: Database, state: IntakeState): Promise<ActivityCard[]> {
  const b = state.brief;
  const list = suggestActivities({ theme: b.theme, loves: b.loves ?? [], age: b.child?.age_turning, occasion: b.occasion ?? "birthday" });
  let idea = b.mia_activity_idea;
  if (idea === undefined) {
    idea = await miaActivityIdea(
      { provider: miaProvider(), log: new DbModelLog(db) },
      { theme: b.theme, loves: b.loves ?? [], age: b.child?.age_turning, avoid: list.map((a) => a.name) },
    );
    await rememberMiaActivityIdea({ db, clock: systemClock, config }, state.sessionId, idea ? { name: idea.name, description: idea.description } : null);
  }
  return [...list, ...(idea ? [{ name: idea.name, description: idea.description, fit: "mia" as const }] : [])];
}
