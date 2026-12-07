"use server";
// The /workshops forms post here. Anyone can call a Server Action directly, so every check
// happens here, not only in the page.
import { serverDb } from "@/server/db";
import { serverSenders } from "@/server/senders";
import { isBot, parseWorkshopDetails, parseWorkshopSignup } from "@/workshops/schema";
import { saveWorkshopDetails, saveWorkshopSignup } from "@/workshops/save";

export type WorkshopJoinState =
  | { status: "idle" }
  | { status: "invalid"; errors: Record<string, string> }
  // token links the optional step 2 to this row; empty for a bot, whose step 2 is then dropped too.
  | { status: "joined"; token: string; source: string }
  | { status: "failed"; detail?: string };

/** On preview links only, the reason a save failed, so a tester can report it. Never on the live site. */
function previewDetail(err: unknown): string | undefined {
  if (process.env.VERCEL_ENV !== "preview") return undefined;
  const e = err as { message?: string; cause?: { message?: string; code?: string } };
  return [e?.cause?.code, e?.cause?.message ?? e?.message].filter(Boolean).join(" ").slice(0, 300) || String(err).slice(0, 300);
}

export async function joinWorkshops(_prev: WorkshopJoinState, formData: FormData): Promise<WorkshopJoinState> {
  const parsed = parseWorkshopSignup(formData);
  if (!parsed.ok) {
    // A bot sees the normal thank-you and nothing is saved.
    if (parsed.bot) return { status: "joined", token: "", source: "direct" };
    return { status: "invalid", errors: parsed.errors };
  }
  try {
    // "joined" or "already": the visitor sees the same thank-you either way.
    const db = serverDb();
    const r = await saveWorkshopSignup(db, serverSenders(db), parsed.value);
    return { status: "joined", token: r.token, source: parsed.value.source };
  } catch (err) {
    console.error("workshops sign-up save failed", err);
    return { status: "failed", detail: previewDetail(err) };
  }
}

export type WorkshopDetailsState = { status: "idle" } | { status: "invalid"; errors: Record<string, string> } | { status: "saved" } | { status: "failed"; detail?: string };

export async function sendWorkshopDetails(_prev: WorkshopDetailsState, formData: FormData): Promise<WorkshopDetailsState> {
  if (isBot(formData)) return { status: "saved" };
  const parsed = parseWorkshopDetails(formData);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  try {
    await saveWorkshopDetails(serverDb(), String(formData.get("token") ?? ""), parsed.value);
    return { status: "saved" };
  } catch (err) {
    console.error("workshops details save failed", err);
    return { status: "failed", detail: previewDetail(err) };
  }
}
