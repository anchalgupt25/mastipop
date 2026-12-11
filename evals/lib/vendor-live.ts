// Live scorer for vendor_extraction: runs Mia's real vendor turn with tools that only record what she
// tries to save, then compares those values with the expected fields. Nothing touches a database.
import { MemoryModelLog, type ModelProvider } from "@/mia";
import { runVendorTurn, type VendorToolHandlers } from "@/mia/vendor/turn";
import { checkVendorField } from "@/vendor/fields";
import { checkPackage } from "@/vendor/rate-card";
import { emptyProfile, openingAnswered, type VendorProfile } from "@/vendor/profile";
import { nextVendorStep, type VendorStep } from "@/vendor/steps";
import { config } from "@/config";
import type { EvalCase } from "./index";
import type { Score } from "./scorers";


const norm = (v: unknown): unknown => {
  if (typeof v === "string") return v.trim().toLowerCase();
  if (Array.isArray(v)) return v.map(norm).sort((a, b) => String(a).localeCompare(String(b)));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== null).map(([k, x]) => [k, norm(x)]));
  return v;
};
const same = (a: unknown, b: unknown) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
/** Every expected key matches; extra keys Mia added are fine. */
const covers = (got: Record<string, unknown>, want: Record<string, unknown>) => Object.entries(want).every(([k, v]) => same(got[k], v));

/** A complete profile (terms aside); removing one thing from it lands on that step. */
function complete(categories: string[]): VendorProfile {
  return {
    ...emptyProfile("eval"),
    ...openingAnswered(categories),
    state: "PROFILE_DRAFT",
    categories: categories.length ? categories : ["decor"],
    sourceChoice: "link",
    // Step 2 done (since 2026-12-04): an Instagram page, no website, prices to be made together.
    links: [{ kind: "instagram", url: "https://www.instagram.com/example.pro", ownerChecked: false }],
    hasLink: true,
    noWebsite: true,
    ratecard: "together",
    studioAddress: "12 Example Ct, Fremont, CA 94538",
    phone: "+15105550100",
    zelle: "+15105550100",
    contactName: "Sam Lee",
    displayName: "Sam L.",
    city: "Fremont",
    homeZip: "94538",
    phoneVerified: true,
    flags: { profile_ok: true, prices_done: true },
    photos: [1, 2, 3].map((i) => ({ id: `p${i}`, sha256: `s${i}`, setup: `setup ${i}` })),
    packages: [{ id: "k", category: categories[0] ?? "decor", name: "Basic", priceRule: "flat", baseCents: 10000, confirmed: true }],
    travelFeeRule: { fee_outside_cents: 0 },
    serviceArea: { cities: ["Fremont"] },
    weekends: { sat: true, sun: true },
    legalName: "Sam Lee",
    emailVerified: true,
    ageConfirmed: true,
    whatsappOptIn: true,
    contactChannel: "whatsapp",
    bakerPermit: categories.includes("cakes") ? "none" : null,
  };
}

const AT_STEP: Record<string, Partial<VendorProfile>> = {
  "0": { experience: null, story: null, categories: [] },
  "0e": { contactEmail: null, email: null, emailVerified: false, motivations: [], categories: [] },
  "0b": { motivations: [], categories: [] },
  "1": { categories: [] },
  "1b": { specialties: {}, specialtiesConfirmed: [] },
  "1d": { specialties: { activities: ["slime"] }, activityAges: {} },
  "1t": { specialties: { activities: ["slime"] }, activityAges: { slime: { safeMin: 4, bestMin: 5, bestMax: 9 } }, kidsSeating: null },
  "1c": { eventsDone: null },
  "2": { links: [], hasLink: false, noSocial: false },
  "2b": { contactName: null },
  "2c": { city: null, homeZip: null },
  "4": { flags: {} },
  "6": { packages: [] },
  "6b": { travelFeeRule: null },
  "7": { serviceArea: null, weekends: null },
  "8": { legalName: null },
  "8a": { bakerPermit: null },
  "9": {},
};

function stepFor(id: string, categories: string[]): VendorStep {
  const step = nextVendorStep({ ...complete(categories), ...(AT_STEP[id] ?? {}) }, config);
  if (step.id !== id) throw new Error(`eval case asks for step ${id}, but the fixture lands on ${step.id}`);
  return step;
}

export async function scoreVendorExtraction(cases: EvalCase[], provider: ModelProvider): Promise<Score> {
  let fields = 0;
  let matched = 0;
  const failures: string[] = [];
  for (const c of cases) {
    const saved: Record<string, unknown> = {};
    const packages: Record<string, unknown>[] = [];
    const tools: VendorToolHandlers = {
      save_vendor_field: async ({ field, value }) => {
        const r = checkVendorField(field, value);
        if (r.ok && field === "specialties") {
          // Mia may save a kind of work's specialties in more than one call; they add up, as in the app.
          const v = r.value as { category: string; items: string[] };
          const prev = (saved.specialties as { items: string[] } | undefined)?.items ?? [];
          saved.specialties = { category: v.category, items: [...prev, ...v.items] };
        } else if (r.ok) saved[field] = r.value;
        return r.ok ? { ok: true, next_step: { id: "next", question: "(eval) carry on" } } : { ok: false, reason: r.reason };
      },
      propose_rate_card: async ({ packages: list }) => {
        for (const p of list ?? []) {
          const r = checkPackage(p);
          if (r.ok) packages.push(r.value as Record<string, unknown>);
        }
        return { ok: true, saved_as_drafts: packages.map((p) => ({ name: p.name })) };
      },
      escalate_to_ops: async () => ({ ok: true }),
    };
    const categories = (c.categories as string[] | undefined) ?? [];
    await runVendorTurn({ provider, log: new MemoryModelLog() }, { profile: { categories }, step: stepFor(String(c.step), categories), firstName: null, history: [], userText: String(c.input), tools });

    const want = c.expect as Record<string, unknown>;
    if (Object.keys(want).length === 0) {
      fields++;
      const clean = Object.keys(saved).length === 0 && packages.length === 0;
      if (clean) matched++;
      else failures.push(`${c.id}: saved ${JSON.stringify({ ...saved, packages })} when nothing should be`);
      continue;
    }
    for (const [k, v] of Object.entries(want)) {
      fields++;
      if (k === "packages") {
        const expected = v as Record<string, unknown>[];
        const ok = expected.length === packages.length && expected.every((e) => packages.some((p) => covers(p, e)));
        if (ok) matched++;
        else failures.push(`${c.id}: packages ${JSON.stringify(packages)}`);
      } else if (k === "motivations" || k === "specialties" || k === "events_done") {
        // What matters to them, and what they've done: every expected id is there (their own extra words are fine).
        const flat = k !== "specialties";
        const got = (flat ? saved[k] : (saved[k] as { items?: string[] } | undefined)?.items) as string[] | undefined;
        const want = (flat ? v : (v as { items: string[] }).items) as string[];
        const sameCategory = flat || (saved[k] as { category?: string } | undefined)?.category === (v as { category: string }).category;
        if (sameCategory && want.every((x) => got?.includes(x))) matched++;
        else failures.push(`${c.id}: ${k} = ${JSON.stringify(saved[k])}`);
      } else if (typeof v === "object" && v && !Array.isArray(v) ? covers((saved[k] ?? {}) as Record<string, unknown>, v as Record<string, unknown>) : same(saved[k], v)) matched++;
      else failures.push(`${c.id}: ${k} = ${JSON.stringify(saved[k])}`);
    }
  }
  return { pct: fields ? Math.round((matched / fields) * 1000) / 10 : 0, scored: fields, failures };
}
