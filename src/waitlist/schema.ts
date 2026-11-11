// Waitlist forms (docs/flows/01-waitlist-site.md). Validates FormData from the page
// and returns either a clean entry or field-level messages in plain words.
import { z } from "zod";
import { localDate } from "@/time";

import { HOST_CITIES, VENDOR_CATEGORIES } from "./options";
export { HOST_CITIES, VENDOR_CATEGORIES };
import { detectSource, UTM_KEYS, type Source } from "./source";
export { detectSource, type Source };

const EMAIL_MESSAGE = "Please check your email. It should look like name@example.com.";
const email = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, EMAIL_MESSAGE);
const name = z.string().trim().min(1, "Please tell us your name.").max(100);

/** US numbers only for now; stored as +1XXXXXXXXXX. */
const usPhone = z
  .string()
  .trim()
  .min(1, "Please add a phone number so we can text you.")
  .transform((v, ctx) => {
    let digits = v.replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
    if (digits.length !== 10) {
      ctx.addIssue({ code: "custom", message: "Please check the phone number. It should have 10 digits." });
      return z.NEVER;
    }
    return `+1${digits}`;
  });

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? undefined : v))
    .optional();

const hostSchema = z.object({
  kind: z.literal("host"),
  name,
  email,
  city: z.enum(HOST_CITIES, { error: "Please choose your city." }),
  cityOther: optionalText(80),
  partyMonth: z
    .string()
    .trim()
    .transform((v) => (v === "" ? undefined : v))
    .pipe(z.string().regex(/^\d{4}-\d{2}$/, "Please pick a month.").optional())
    .optional(),
  consentMarketing: z.boolean(),
});

const vendorSchema = z.object({
  kind: z.literal("vendor"),
  name,
  email,
  phone: usPhone,
  businessName: optionalText(120),
  categories: z.array(z.enum(VENDOR_CATEGORIES)).min(1, "Please choose at least one thing you do."),
  link: optionalText(200),
});

type Tracking = { source: Source; utm: Record<string, string> };
export type HostEntry = z.infer<typeof hostSchema> & Tracking;
export type VendorEntry = Omit<z.infer<typeof vendorSchema>, "phone"> & { phone: string } & Tracking;
export type WaitlistEntry = HostEntry | VendorEntry;

export type ParseResult =
  | { ok: true; entry: WaitlistEntry }
  | { ok: false; errors: Record<string, string>; bot?: true };

const INCOMPLETE = "incomplete";

/** The page sends Month and Year as two dropdowns; older links or tests may send "YYYY-MM". */
function partyMonthFrom(fd: FormData): string {
  const m = String(fd.get("partyMonthMonth") ?? "").trim();
  const y = String(fd.get("partyMonthYear") ?? "").trim();
  if (m || y) return m && y ? `${y}-${m.padStart(2, "0")}` : INCOMPLETE;
  return String(fd.get("partyMonth") ?? "");
}

export function parseWaitlistForm(fd: FormData, now: Date = new Date()): ParseResult {
  // Hidden field real people never see or fill.
  if (String(fd.get("website") ?? "").trim() !== "") return { ok: false, bot: true, errors: {} };

  const utm: Record<string, string> = {};
  for (const k of UTM_KEYS) {
    const v = String(fd.get(k) ?? "").trim().slice(0, 100);
    if (v) utm[k] = v;
  }
  const tracking: Tracking = { source: detectSource(utm), utm };
  const text = (k: string) => String(fd.get(k) ?? "");

  const kind = text("kind");
  const result =
    kind === "vendor"
      ? vendorSchema.safeParse({
          kind,
          name: text("name"),
          email: text("email"),
          phone: text("phone"),
          businessName: text("businessName"),
          categories: fd.getAll("categories").map(String),
          link: text("link"),
        })
      : hostSchema.safeParse({
          kind: "host",
          name: text("name"),
          email: text("email"),
          city: fd.get("city") ?? undefined,
          cityOther: text("cityOther"),
          partyMonth: partyMonthFrom(fd),
          consentMarketing: fd.get("consentMarketing") === "on",
        });

  if (kind !== "vendor" && partyMonthFrom(fd) === INCOMPLETE) {
    return { ok: false, errors: { partyMonth: "Please pick both the month and the year." } };
  }
  if (result.success && result.data.kind === "host" && result.data.partyMonth && result.data.partyMonth < localDate(now).slice(0, 7)) {
    return { ok: false, errors: { partyMonth: "Please pick this month or later." } };
  }
  if (!result.success) {
    const errors: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const key = String(issue.path[0] ?? "form");
      errors[key] ??= key === "email" ? EMAIL_MESSAGE : key === "city" ? "Please choose your city." : issue.message;
    }
    return { ok: false, errors };
  }
  return { ok: true, entry: { ...result.data, ...tracking } as WaitlistEntry };
}
