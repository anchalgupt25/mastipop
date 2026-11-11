"use server";
// The waitlist form posts here. Anyone can call a Server Action directly, so all
// checks happen here, not only in the page.
import { serverDb } from "@/server/db";
import { serverSenders } from "@/server/senders";
import { parseWaitlistForm } from "@/waitlist/schema";
import { saveWaitlistEntry } from "@/waitlist/save";
import type { Source } from "@/waitlist/source";

export type WaitlistState =
  | { status: "idle" }
  | { status: "invalid"; errors: Record<string, string> }
  | { status: "joined"; kind: "host" | "vendor"; source: Source }
  | { status: "failed" };

export async function joinWaitlist(_prev: WaitlistState, formData: FormData): Promise<WaitlistState> {
  const parsed = parseWaitlistForm(formData);
  if (!parsed.ok) {
    // A bot sees the normal thank-you and nothing is saved.
    if (parsed.bot) return { status: "joined", kind: formData.get("kind") === "vendor" ? "vendor" : "host", source: "direct" };
    return { status: "invalid", errors: parsed.errors };
  }
  try {
    const db = serverDb();
    // "joined" or "already": the visitor sees the same thank-you either way.
    await saveWaitlistEntry(db, serverSenders(db), parsed.entry);
    return { status: "joined", kind: parsed.entry.kind, source: parsed.entry.source };
  } catch (err) {
    console.error("waitlist save failed", err);
    return { status: "failed" };
  }
}
