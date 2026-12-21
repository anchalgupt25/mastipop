// Mia's pre-vetting report (business-rules §9): each check is pass · flag · fail with its evidence.
// It's worked out by code from the saved profile. Mia never approves; the founder does.
import type { Config } from "@/config";
import { categoryOf, doesWork } from "./categories";
import { rentsJumpers } from "./p0";
import { inLaunchArea } from "./launch-area";
import { photosShowRange } from "./p0";
import type { VendorProfile } from "./profile";
import { quoteAbovePublic } from "./rate-card";
import { handleLooksLike } from "./sources";

export type CheckResult = "pass" | "flag" | "fail";
export interface PrevettingCheck {
  name: string;
  result: CheckResult;
  evidence: string;
}
export interface PrevettingReport {
  checks: PrevettingCheck[];
  overall: "pass" | "review" | "not_yet";
}

export function runPrevetting(p: VendorProfile, cfg: Config): PrevettingReport {
  const checks: PrevettingCheck[] = [];
  const add = (name: string, result: CheckResult, evidence: string) => checks.push({ name, result, evidence });

  // First: is the page they shared really theirs? The founder opens it and compares (manual vetting in the alpha).
  const said = [p.contactName, p.businessName].filter(Boolean).join(", ") || "no name yet";
  if (!p.links.length) {
    add("page_owner", "flag", `No Instagram, Facebook page or website shared: their own photos are the evidence. Check they are who they say (${said}).`);
  } else if (p.links.every((l) => l.ownerChecked)) {
    add("page_owner", "pass", `Founder confirmed ${p.links.map((l) => l.url).join(", ")} belongs to ${said}`);
  } else {
    const notes = p.links
      .filter((l) => !l.ownerChecked)
      .map((l) => `Open ${l.url} and check it's theirs: they said ${said}. ${handleLooksLike(l.url, [p.contactName, p.businessName, p.displayName]) ? "The handle looks like the name they gave." : "The handle doesn't look like the name they gave, so ask them about it."}`);
    add("page_owner", "flag", notes.join(" "));
  }

  const priced = p.packages.filter((k) => k.confirmed);
  add("priced_service", priced.length ? "pass" : "fail", priced.length ? `${priced.length} confirmed package(s)` : "No confirmed package with a price");

  const uniquePhotos = new Set(p.photos.map((ph) => ph.sha256)).size;
  if (photosShowRange(p.photos, cfg)) add("photos", "pass", `${uniquePhotos} photos showing more than one setup`);
  else if (p.hasLink) add("photos", "flag", `${uniquePhotos} photos; work shown by a link that is read in slice 3`);
  else add("photos", "fail", `${uniquePhotos} photos, fewer than ${cfg.vendor_p0.min_work_photos_alpha} or all of one setup`);

  add("found_elsewhere", "flag", "No automatic reverse-image search in the alpha: founder checks the photos by hand");

  const scores = p.photos.map((ph) => (ph as { qualityScore?: number }).qualityScore).filter((s): s is number => typeof s === "number");
  if (!scores.length) add("quality", "flag", "Photos not scored yet: founder checks quality by hand");
  else {
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    add("quality", avg >= cfg.prevetting.min_quality_avg ? "pass" : "flag", `Average photo score ${avg.toFixed(1)} of 5`);
  }

  const above = priced.filter(quoteAbovePublic);
  add("quote_vs_public", above.length ? "fail" : "pass", above.length ? `Quote above public price: ${above.map((k) => k.name).join(", ")}` : "Every quote equals the vendor's own public price");

  const docNotes: string[] = [];
  const usdOf = (c: number | undefined) => `$${((c ?? 0) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  const rentalSummary = (r: NonNullable<typeof p.categoryAnswers.rental_details>) =>
    [
      r.delivery === "fee" ? `delivery ${usdOf(r.delivery_fee_cents)}` : r.delivery === "included" ? "delivery included" : "pickup only",
      r.setup === "fee" ? `setup ${usdOf(r.setup_fee_cents)}` : r.setup === "included" ? "setup included" : "drop-off, no setup",
      r.generator === "fee" ? `generator ${usdOf(r.generator_fee_cents)}` : r.generator === "included" ? "generator included" : "no generator",
      r.hours_included == null ? "covers the whole day" : `covers ${r.hours_included} hours${r.extra_hour_cents !== undefined ? `, ${usdOf(r.extra_hour_cents)} per extra hour` : ""}`,
      r.setup_timing === "day_before_ok" ? "can set up the day before" : "sets up on party day",
      r.pickup_timing === "next_day" ? "picks up the next day" : "picks up after the party",
      ...(r.other_charges ? [`other charges: ${r.other_charges}`] : []),
    ].join(", ");
  let docResult: CheckResult = "pass";
  const flag = (note: string) => {
    docNotes.push(note);
    docResult = "flag";
  };
  if (p.categories.some((c) => categoryOf(c).category === "cake")) {
    if (p.bakerPermit === "none" || !p.bakerPermit) flag("Baker with no permit: no cake jobs until one is added");
    else docNotes.push(`Baker permit: ${p.bakerPermit} (photo on file)`);
    const d = p.categoryAnswers.cake_delivery;
    const usd = (c: number | undefined) => `$${((c ?? 0) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
    if (d?.delivers_to_venue) docNotes.push(`Delivers cake to the venue: ${usd(d.same_city_fee_cents)} in ${p.city ?? "their city"}, ${usd(d.bay_area_fee_cents)} elsewhere in the Bay Area`);
    else if (d?.delivers_to_venue === false) docNotes.push("Cake pickup only, no delivery");
  }
  if (doesWork(p, "activities", "face_painting")) {
    if (p.categoryAnswers.cosmetic_grade) docNotes.push("Cosmetic-grade paints");
    else flag("Paints not confirmed cosmetic-grade");
  }
  if (doesWork(p, "activities", "slime")) {
    if (p.categoryAnswers.borax_free) docNotes.push("Borax-free slime");
    else flag("Slime not confirmed borax-free");
  }
  if (p.categories.includes("rentals")) {
    const r = p.categoryAnswers.rental_details;
    if (r) docNotes.push(`Rentals: ${rentalSummary(r)}`);
    if (rentsJumpers(p)) {
      // Not required (founder 2026-12-20): noted so jobs at venues that ask can go to an insured pro.
      const cert = p.documents.some((d) => d.kind === "insurance");
      if (p.categoryAnswers.has_jumper_insurance) docNotes.push(cert ? "Jumper liability insurance, certificate on file" : "Says they have jumper liability insurance (no certificate yet)");
      else if (p.categoryAnswers.has_jumper_insurance === false) docNotes.push("No jumper liability insurance (only venues that don't ask for it)");
    }
  }
  add("documents", docResult, docNotes.join("; ") || "No category documents needed");

  const inside = !!p.homeZip && inLaunchArea(p.homeZip, cfg);
  add("launch_area", inside ? "pass" : "fail", inside ? `Home ZIP ${p.homeZip} is in the launch area` : `Home ZIP ${p.homeZip ?? "missing"} is outside the launch area`);

  add("terms", p.termsAccepted ? "pass" : "fail", p.termsAccepted ? "Partner terms accepted" : "Terms not accepted");

  const overall = checks.some((c) => c.result === "fail") ? "not_yet" : checks.some((c) => c.result === "flag") ? "review" : "pass";
  return { checks, overall };
}
