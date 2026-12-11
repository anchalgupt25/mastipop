import "server-only";
// The vendor onboarding chat on the server: history in `messages`, Mia's tools bound to this vendor,
// and which Mia runs (the real one, or the scripted one for tests and previews).
import { activitiesToAge, describeAges } from "@/vendor/activity-ages";
import { describeSeating } from "@/vendor/kids-seating";
import { desc, eq } from "drizzle-orm";
import { config } from "@/config";
import type { Database } from "@/db";
import { messages, opsFlags } from "@/db/schema";
import { DbModelLog, type ModelProvider } from "@/mia";
import { AnthropicProvider } from "@/mia/anthropic";
import { ScriptedVendorMia } from "@/mia/vendor/scripted";
import { MIA_VENDOR_FIELDS } from "@/mia/vendor/prompt";
import { runVendorTurn, type VendorToolHandlers } from "@/mia/vendor/turn";
import { systemClock } from "@/time";
import { categoryLabel } from "@/vendor/categories";
import { mediaStoreFromEnv, type MediaStore } from "@/vendor/media";
import { chooseSource, getOnboarding, saveVendorField, savePackage, type OnboardingDeps, type OnboardingState } from "@/vendor/onboarding";
import type { VendorProfile } from "@/vendor/profile";
import { describePrice } from "@/vendor/rate-card";
import { detectSource } from "@/vendor/sources";

export type ChatMessage = { from: "mia" | "me"; text: string };

let provider: ModelProvider | undefined;
export function vendorMiaProvider(): ModelProvider {
  if (provider) return provider;
  provider = process.env.MIA_PROVIDER === "scripted" ? new ScriptedVendorMia() : new AnthropicProvider();
  return provider;
}

let media: MediaStore | undefined;
export function vendorMedia(): MediaStore {
  media ??= mediaStoreFromEnv();
  return media;
}

export function onboardingDeps(db: Database): OnboardingDeps {
  return { db, clock: systemClock, config, media: vendorMedia(), model: { provider: vendorMiaProvider(), log: new DbModelLog(db) } };
}

const thread = (vendorId: string) => `vendor:${vendorId}`;

export async function vendorChatHistory(db: Database, vendorId: string, limit = 40): Promise<ChatMessage[]> {
  const rows = await db
    .select({ direction: messages.direction, body: messages.body })
    .from(messages)
    .where(eq(messages.thread, thread(vendorId)))
    .orderBy(desc(messages.createdAt))
    .limit(limit);
  return rows.reverse().map((r) => ({ from: r.direction === "out" ? "mia" : "me", text: r.body }));
}

export async function recordVendorMessage(db: Database, vendorId: string, from: "mia" | "me", text: string) {
  await db.insert(messages).values({ thread: thread(vendorId), direction: from === "mia" ? "out" : "in", channel: "web", body: text, mode: "log" });
}

/** The vendor's own draft as Mia sees it: their own details and prices, nothing about anyone else. */
export function miaView(p: VendorProfile) {
  return {
    experience: p.experience,
    their_story: p.story || null,
    what_matters_to_them: p.motivations,
    categories: p.categories.map(categoryLabel),
    specialties: p.specialties,
    kids_seating: p.categories.includes("activities") ? describeSeating(p.kidsSeating) : null,
    activity_ages: Object.fromEntries(activitiesToAge(p).map((a) => [a.label, p.activityAges[a.key] ? describeAges(p.activityAges[a.key]!) : null])),
    contact_name: p.contactName,
    business_name: p.businessName,
    display_name: p.displayName,
    city: p.city,
    home_zip: p.homeZip,
    bio: p.bio,
    phone_confirmed: p.phoneVerified,
    email_confirmed: p.emailVerified,
    photos: p.photos.length,
    packages: p.packages.map((k) => ({ category: categoryLabel(k.category), name: k.name, price: describePrice(k, k.category), confirmed: k.confirmed })),
    travel_fee_rule: p.travelFeeRule,
    service_area: p.serviceArea,
    weekends: p.weekends,
    baker_permit: p.bakerPermit,
    category_answers: p.categoryAnswers,
  };
}

const firstName = (p: VendorProfile) => p.contactName?.split(/\s+/)[0] ?? null;

function stepOut(s: OnboardingState) {
  return { id: s.step.id, fields: s.step.fields, question: s.step.question };
}

function handlersFor(db: Database, vendorId: string): VendorToolHandlers {
  const deps = onboardingDeps(db);
  return {
    save_vendor_field: async ({ field, value }) => {
      if (!(MIA_VENDOR_FIELDS as readonly string[]).includes(field)) return { ok: false, reason: `That one is a tap for the vendor, not a field I can save.` };
      const r = await saveVendorField(deps, vendorId, field, value);
      return r.ok ? { ok: true, next_step: stepOut(r) } : { ok: false, reason: r.reason, current_step: stepOut(r) };
    },
    propose_rate_card: async ({ packages }) => {
      const saved: { name: string; price: string }[] = [];
      const rejected: { name: string; reason: string }[] = [];
      let last: OnboardingState | undefined;
      for (const raw of (packages ?? []).slice(0, 12)) {
        const r = await savePackage(deps, vendorId, raw as never);
        last = r;
        const name = String((raw as { name?: unknown }).name ?? "package");
        if (r.ok) {
          const pkg = r.profile.packages.find((k) => k.id === r.packageId)!;
          saved.push({ name: pkg.name, price: describePrice(pkg, pkg.category) });
        } else rejected.push({ name, reason: r.reason });
      }
      return {
        ok: rejected.length === 0,
        saved_as_drafts: saved,
        rejected,
        note: "Drafts only: the vendor taps Confirm on each.",
        next_step: last ? stepOut(last) : undefined,
      };
    },
    escalate_to_ops: async ({ reason, summary }) => {
      await db.insert(opsFlags).values({ kind: "mia_escalation", entity: "vendor", entityId: vendorId, note: `${reason}: ${summary ?? ""}`.slice(0, 500) });
      return { ok: true };
    },
  };
}

/** One typed message from the vendor and Mia's reply. A pasted link is recognised by code first. */
export async function vendorChatTurn(db: Database, vendorId: string, userText: string, opts: { recordUser?: boolean } = {}) {
  const deps = onboardingDeps(db);
  let state = await getOnboarding(deps, vendorId);
  const history = (await vendorChatHistory(db, vendorId, 20)).map((m) => ({ role: m.from === "mia" ? ("assistant" as const) : ("user" as const), content: m.text }));
  if (opts.recordUser !== false) await recordVendorMessage(db, vendorId, "me", userText);

  const link = ["0", "1", "2", "2w"].includes(state.step.id) ? detectSource(userText) : null;
  const extra: { name: string; result: Record<string, unknown> }[] = [];
  // Anything they write about their work early on is their story, saved by code in their own words (it starts
  // their bio). Mia picks out their areas and what they've done; they confirm those by tap.
  // Step 0e: an email typed in the chat is saved by code too (unconfirmed, like the form).
  const typedEmail = state.step.id === "0e" ? userText.match(/[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>().,;:!?]{2,}/)?.[0] : undefined;
  if (typedEmail) {
    const saved = await saveVendorField(deps, vendorId, "contact_email", typedEmail);
    if (saved.ok) {
      state = saved;
      extra.push({ name: "save_email", result: { ok: true, note: "Saved their email (not confirmed yet; a code comes later).", next_step: stepOut(state) } });
    }
  }
  if (["0", "0e", "0b", "1"].includes(state.step.id) && !typedEmail && !link && !state.profile.story && userText.trim().length >= 20) {
    state = await saveVendorField(deps, vendorId, "story", userText.trim().slice(0, 800));
    extra.push({ name: "save_story", result: { ok: true, note: "Saved as their story, in their words.", next_step: stepOut(state) } });
  }
  if (link) {
    state = await chooseSource(deps, vendorId, { choice: "link", link: userText.trim() });
    extra.push({ name: "save_source", result: { ok: true, kind: link.kind, note: "Saved. The MastiPop team reads it; meanwhile carry on with the next step.", next_step: stepOut(state) } });
  }

  const result = await runVendorTurn(
    { provider: vendorMiaProvider(), log: new DbModelLog(db) },
    {
      profile: miaView(state.profile) as Record<string, unknown>,
      step: state.step,
      firstName: firstName(state.profile),
      history,
      userText: link ? `${userText}\n(Code saved this as their ${link.kind} link.)` : userText,
      tools: handlersFor(db, vendorId),
    },
  );
  await recordVendorMessage(db, vendorId, "mia", result.reply);
  return { ...result, toolResults: [...extra, ...result.toolResults] };
}

export function vendorOpeningLine(s: OnboardingState, returning: boolean): string {
  const name = firstName(s.profile);
  if (!returning) return s.step.question;
  return `${name ? `Welcome back, ${name}.` : "Welcome back."} ${s.step.question}`;
}
