// /workshops sign-up in two steps. Step 1 (email, what they teach, city) is required; step 2
// (stage, what's hardest, where they'd host, mobile) is optional and joins the same row.
import { z } from "zod";
import { WORKSHOP_BLOCKERS, WORKSHOP_CITIES, WORKSHOP_STAGES, WORKSHOP_TEACH, WORKSHOP_VENUES } from "./options";
import { WORKSHOP_UTM_KEYS, cleanSource } from "./source";

export const EMAIL_MESSAGE = "Please enter a valid email, like name@example.com.";
const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, EMAIL_MESSAGE)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, EMAIL_MESSAGE);

export type WorkshopSignup = {
  email: string;
  teach: (typeof WORKSHOP_TEACH)[number];
  city: (typeof WORKSHOP_CITIES)[number];
  source: string;
  utm: Record<string, string>;
};

export type WorkshopDetails = {
  stage?: (typeof WORKSHOP_STAGES)[number];
  blocker?: (typeof WORKSHOP_BLOCKERS)[number];
  venue?: (typeof WORKSHOP_VENUES)[number];
  phone?: string;
};

type Parsed<T> = { ok: true; value: T } | { ok: false; errors: Record<string, string>; bot?: true };

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "");

/** Hidden "company" field: people never see or fill it, so a filled one is a bot. */
export const isBot = (fd: FormData) => text(fd, "company").trim() !== "";

const step1 = z.object({
  email,
  teach: z.enum(WORKSHOP_TEACH, { error: "Pick what you teach and where." }),
  city: z.enum(WORKSHOP_CITIES, { error: "Pick what you teach and where." }),
});

export function parseWorkshopSignup(fd: FormData): Parsed<WorkshopSignup> {
  if (isBot(fd)) return { ok: false, bot: true, errors: {} };
  const r = step1.safeParse({
    email: text(fd, "email"),
    teach: fd.get("teach") ?? undefined,
    city: fd.get("city") ?? undefined,
  });
  if (!r.success) {
    const errors: Record<string, string> = {};
    for (const issue of r.error.issues) errors[String(issue.path[0] ?? "form")] ??= issue.message;
    return { ok: false, errors };
  }
  const utm: Record<string, string> = {};
  for (const k of WORKSHOP_UTM_KEYS) {
    const v = text(fd, k).trim().slice(0, 100);
    if (v) utm[k] = v;
  }
  return {
    ok: true,
    value: { ...r.data, source: cleanSource(text(fd, "source")), utm },
  };
}

/** US numbers only, stored as +1XXXXXXXXXX (same rule as the pros waitlist). Empty is fine. */
const phone = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return undefined;
    let digits = v.replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
    if (digits.length !== 10) {
      ctx.addIssue({
        code: "custom",
        message: "Check the mobile number. It should have 10 digits.",
      });
      return z.NEVER;
    }
    return `+1${digits}`;
  });

const blankToUndefined = (v: unknown) => (v === "" || v === null ? undefined : v);

const step2 = z.object({
  stage: z.preprocess(blankToUndefined, z.enum(WORKSHOP_STAGES).optional()),
  blocker: z.preprocess(blankToUndefined, z.enum(WORKSHOP_BLOCKERS).optional()),
  venue: z.preprocess(blankToUndefined, z.enum(WORKSHOP_VENUES).optional()),
  phone,
});

export function parseWorkshopDetails(fd: FormData): Parsed<WorkshopDetails> {
  const r = step2.safeParse({
    stage: fd.get("stage"),
    blocker: fd.get("blocker"),
    venue: fd.get("venue"),
    phone: text(fd, "phone"),
  });
  if (!r.success) {
    const errors: Record<string, string> = {};
    for (const issue of r.error.issues) errors[String(issue.path[0] ?? "form")] ??= issue.message;
    return { ok: false, errors };
  }
  const value = Object.fromEntries(Object.entries(r.data).filter(([, v]) => v !== undefined)) as WorkshopDetails;
  return { ok: true, value };
}
