"use server";
// Server actions for /ops (flow 09). Anyone can call a Server Action directly, so every action
// checks the founder's sign-in first (allow-list + session), not just the page.
import { cookies, headers } from "next/headers";
import { config } from "@/config";
import { sendEmailCode, verifyEmailCode } from "@/auth/host";
import { createOpsSession, endOpsSession, isOpsEmail, opsUser } from "@/auth/ops";
import { toCsv } from "@/ops/csv";
import { applyImport, listPros, nextSheetId, planImport, proDetail, removeOption, type ProRow } from "@/ops/price-table";
import { OPTION_COLUMNS, VENDOR_COLUMNS, readOptionsCsv, readVendorsCsv, type RowProblem, type SheetOption, type SheetPro } from "@/ops/rate-card-sheet";
import { serverDb } from "@/server/db";
import { serverSenders } from "@/server/senders";
import { and, desc, eq, inArray, isNotNull, notInArray, or } from "drizzle-orm";
import { bookings, hosts, opsAudit, vendorServices, vendors } from "@/db/schema";
import { CATEGORIES, type Category } from "@/intake/fields";
import { PRO_LEVELS, type ProLevel } from "@/package/build";
import { approveForHost, changePro, reviewView, type ReviewView } from "@/server/package-review";
import { cancelTestRun } from "@/server/test-runs";
import { sampleProsAllowed } from "@/server/package";
import { okQuotePrice } from "@/server/quotes";
import { quoteMia } from "@/server/quote-mia";
import { addAsk, addablePros, askPlan, removeAsk, sendAsks, setAskNote, setAskPrice, type AskPlan, type PlannedAsk } from "@/server/quote-approval";
import type { PhotoArea } from "@/intake/fields";
import { applyQuotePick, chooseQuoteForLine } from "@/server/quote-pick";
import { quoteRequests } from "@/db/schema";
import { cleanTags } from "@/ops/pro-tags";
import { latestSnapshot } from "@/package/store";
import { approvePackage, bookingJobs, bookingPayments, confirmPro, recordPayment } from "@/server/booking";
import { friendlyLocal } from "@/time";
import { PRESETS } from "@/ops/presets";
import { blankDraftCount, clearBlankDrafts } from "@/ops/blank-drafts";
import { approvePro, askPro, confirmPage, confirmPhoneByCall, declinePro, photoLooksFine, photoNotApproved, reviewDetail, reviewList, type ReviewDetail, type ReviewRow } from "@/ops/pro-review";
import { removalPreview, removePro, type RemovalMode } from "@/ops/remove-pro";
import { vendorMedia } from "@/server/vendor-onboarding";
import { decideChange } from "@/vendor/profile-edits";
import { systemClock } from "@/time";
import { listWorkshopSignups } from "@/workshops/save";
import { hostWaitlistView, listHostWaitlist, type HostWaitlistView } from "@/waitlist/list";
import { listApprovedPros, type ApprovedProRow } from "@/ops/approved-pros";
import { hostChat, listHostChats, listProChats, proChat, type ChatLine, type HostChat, type HostChatRow, type JobAskLog, type ProChat, type ProChatRow } from "@/ops/chats";

const OPS_COOKIE = "mp_ops";
const MAX_FILE = 1_000_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const deps = () => ({ db: serverDb(), clock: systemClock, config });

async function me(): Promise<string | null> {
  return opsUser(deps(), (await cookies()).get(OPS_COOKIE)?.value);
}

async function requireOps(): Promise<string> {
  const email = await me();
  if (!email) throw new Error("Please sign in to /ops.");
  return email;
}

// ---------- sign-in ----------

export type SignInView = { stage: "email" | "code" | "done"; email?: string; error?: string; devCode?: string };

export async function opsMe(): Promise<string | null> {
  return me();
}

export async function sendOpsCode(raw: string): Promise<SignInView> {
  const email = String(raw ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return { stage: "email", error: "Please check the email. It should look like name@example.com." };
  // Not on the list: the same screen, and no code is sent.
  if (!isOpsEmail(email)) return { stage: "code", email };
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const senders = serverSenders(serverDb());
  let devCode: string | undefined;
  const showCode = process.env.NODE_ENV === "development" && process.env.SEND_MODE !== "live";
  const send = showCode
    ? { ...senders, email: async (m: Parameters<typeof senders.email>[0]) => { devCode = m.subject?.match(/\b\d{6}\b/)?.[0]; await senders.email(m); } }
    : senders;
  const r = await sendEmailCode({ ...deps(), send }, { email, ip });
  if (r.status === "rate_limited") return { stage: "email", email, error: "Too many codes in the last hour. Please try again later." };
  if (r.status === "locked") return { stage: "email", email, error: `Too many tries. Please wait ${r.minutes} minutes and try again.` };
  return { stage: "code", email, ...(devCode ? { devCode } : {}) };
}

export async function verifyOpsCode(raw: string, code: string): Promise<SignInView> {
  const email = String(raw ?? "").trim().toLowerCase();
  const wrong = { stage: "code" as const, email, error: "That code didn't match. Check the latest email and try again." };
  if (!isOpsEmail(email)) return wrong;
  const r = await verifyEmailCode({ ...deps(), send: serverSenders(serverDb()) }, { email, code: String(code ?? "").slice(0, 10) });
  if (r.status === "invalid") return wrong;
  if (r.status === "expired") return { stage: "email", email, error: "That code has expired. Send a new one." };
  if (r.status === "locked") return { stage: "code", email, error: `Too many tries. Please wait ${r.minutes} minutes and try again.` };
  const s = await createOpsSession(deps(), r.hostId);
  (await cookies()).set(OPS_COOKIE, s.token, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", expires: s.expiresAt });
  return { stage: "done", email };
}

export async function signOutOps(): Promise<void> {
  const jar = await cookies();
  await endOpsSession(deps(), jar.get(OPS_COOKIE)?.value);
  jar.delete(OPS_COOKIE);
}

// ---------- the price table ----------

export async function prosList(): Promise<{ email: string; pros: ProRow[] } | null> {
  const email = await me();
  if (!email) return null;
  return { email, pros: await listPros(serverDb()) };
}

export type ApprovedProView = Omit<ApprovedProRow, "approvedAt"> & { approvedText: string | null };

/** Approved pros, one row per category, with the founder's level and tags (Pros and prices). */
export async function approvedPros(): Promise<ApprovedProView[] | null> {
  if (!(await me())) return null;
  const rows = await listApprovedPros(serverDb(), { includeSample: sampleProsAllowed() });
  return rows.map(({ approvedAt, ...r }) => ({ ...r, approvedText: approvedAt ? friendlyLocal(approvedAt, config) : null }));
}

export interface ImportPreview {
  problems: RowProblem[];
  skipped: number;
  addPros: string[];
  updatePros: string[];
  addOptions: string[];
  updateOptions: string[];
  done?: { pros: number; options: number };
}

async function plan(vendorsText: string, optionsText: string) {
  if (String(vendorsText ?? "").length > MAX_FILE || String(optionsText ?? "").length > MAX_FILE) throw new Error("That file is too big.");
  const v = vendorsText ? readVendorsCsv(String(vendorsText)) : { pros: [], problems: [], skipped: 0 };
  const o = optionsText ? readOptionsCsv(String(optionsText)) : { options: [], problems: [], skipped: 0 };
  const p = await planImport(serverDb(), v.pros, o.options, [...v.problems, ...o.problems]);
  const label = (x: SheetOption) => `${x.sheetId}: ${x.name}`;
  const preview: ImportPreview = {
    problems: p.problems,
    skipped: v.skipped + o.skipped,
    addPros: p.pros.add.map((x) => `${x.sheetId}: ${x.businessName}`),
    updatePros: p.pros.update.map((x) => `${x.sheetId}: ${x.businessName}`),
    addOptions: p.options.add.map(label),
    updateOptions: p.options.update.map(label),
  };
  return { p, preview };
}

export async function previewImport(vendorsText: string, optionsText: string): Promise<ImportPreview> {
  await requireOps();
  return (await plan(vendorsText, optionsText)).preview;
}

/** Imports only when the file has no problems; a problem row blocks the whole import. */
export async function runImport(vendorsText: string, optionsText: string): Promise<ImportPreview> {
  const actor = await requireOps();
  const { p, preview } = await plan(vendorsText, optionsText);
  if (preview.problems.length) return preview;
  return { ...preview, done: await applyImport(serverDb(), p, actor) };
}

// ---------- one pro at a time ----------

export type ProForm = Record<(typeof VENDOR_COLUMNS)[number], string>;
export type OptionForm = Record<(typeof OPTION_COLUMNS)[number], string>;

export async function getPro(sheetId: string): Promise<{ pro: SheetPro; options: (SheetOption & { pkgId: string })[]; sample: boolean; zelle: string | null; vendorId: string } | null> {
  await requireOps();
  return proDetail(serverDb(), String(sheetId ?? "").slice(0, 20));
}

export async function newSheetId(): Promise<string> {
  await requireOps();
  return nextSheetId(serverDb());
}

/** Save a pro from the form. The same checks as a workbook row. */
export async function savePro(form: ProForm): Promise<{ ok: true; sheetId: string } | { ok: false; problems: RowProblem[] }> {
  const actor = await requireOps();
  const row = VENDOR_COLUMNS.map((c) => String(form?.[c] ?? "").slice(0, 500));
  const r = readVendorsCsv(toCsv([[...VENDOR_COLUMNS], row]));
  const blocking = r.problems.filter((x) => !/the other areas are saved/.test(x.message));
  if (blocking.length || !r.pros.length) return { ok: false, problems: blocking.length ? blocking : [{ tab: "Vendors", row: 2, message: "Add the business name." }] };
  const p = await planImport(serverDb(), r.pros, [], []);
  if (p.problems.length) return { ok: false, problems: p.problems };
  await applyImport(serverDb(), p, actor, "ops");
  return { ok: true, sheetId: r.pros[0].sheetId };
}

export async function saveOption(form: OptionForm, replacingPkgId?: string): Promise<{ ok: true } | { ok: false; problems: RowProblem[] }> {
  const actor = await requireOps();
  const row = OPTION_COLUMNS.map((c) => String(form?.[c] ?? "").slice(0, 500));
  const r = readOptionsCsv(toCsv([[...OPTION_COLUMNS], row]));
  if (r.problems.length || !r.options.length) return { ok: false, problems: r.problems.length ? r.problems : [{ tab: "Options", row: 2, message: "Add the option name and price." }] };
  const p = await planImport(serverDb(), [], r.options, []);
  if (p.problems.length) return { ok: false, problems: p.problems };
  // A renamed option replaces the old one.
  if (replacingPkgId) {
    const detail = await proDetail(serverDb(), r.options[0].sheetId);
    const old = detail?.options.find((o) => o.pkgId === replacingPkgId);
    if (old && (old.name.toLowerCase() !== r.options[0].name.toLowerCase() || old.service !== r.options[0].service)) await removeOption(serverDb(), replacingPkgId, actor);
  }
  await applyImport(serverDb(), p, actor, "ops");
  return { ok: true };
}

export async function removePrice(pkgId: string): Promise<void> {
  const actor = await requireOps();
  await removeOption(serverDb(), String(pkgId ?? "").slice(0, 64), actor);
}

// ---------- bookings: approve, pros' yes, money (slice 8) ----------

export interface OpsBooking {
  id: string;
  ref: string | null;
  state: string;
  /** Planned through a private tester link (decisions 2026-12-22): tagged, cancellable, left out of the count. */
  testRun: boolean;
  /** Review step: when the parent was promised their package. */
  reviewDueText: string | null;
  partyDate: string | null;
  zip: string | null;
  kids: number | null;
  hostEmail: string | null;
  promisedText: string | null;
  holdUntilText: string | null;
  totalCents: number;
  collectedCents: number;
  lines: { jobId: string | null; area: string; name: string | null; vendor: string | null; sample: boolean; hostLineCents: number; vendorOfferCents: number; paidDirect: boolean; state: string }[];
  payments: { id: string; kind: string; payee: string; amountCents: number; dueText: string; status: string; reference: string | null; hostConfirmed: boolean }[];
}

const OPEN_STATES = ["HELD", "APPROVED", "SOURCING", "NEEDS_ATTENTION", "CONFIRMED", "BOOKED", "EXPIRED"];
/** Packages the founder is checking, or that the parent has but hasn't held yet. */
const REVIEW_STATES = ["PACKAGE_REVIEW", "PACKAGE_SHOWN"];

export async function bookingsList(): Promise<OpsBooking[] | null> {
  if (!(await me())) return null;
  const db = serverDb();
  const rows = await db
    .select({ b: bookings, email: hosts.email })
    .from(bookings)
    .leftJoin(hosts, eq(hosts.id, bookings.hostId))
    // Every booking past the package was held by a host; anything else is test or broken data.
    .where(
      or(
        inArray(bookings.state, REVIEW_STATES),
        and(inArray(bookings.state, OPEN_STATES), isNotNull(bookings.heldAt)),
        // Test runs show at every stage until cancelled, so the founder can end one any time.
        and(eq(bookings.testRun, true), notInArray(bookings.state, ["CANCELLED", "CLOSED", "INTAKE"])),
      ),
    )
    .orderBy(desc(bookings.createdAt)) // newest first by real time (tests use a pretend clock for heldAt)
    .limit(100);
  const pays = await bookingPayments(db, rows.map((r) => r.b.id));
  const out: OpsBooking[] = [];
  for (const { b, email } of rows) {
    const snap = await latestSnapshot(db, b.id);
    const js = await bookingJobs(db, b.id);
    const lines = js.length
      ? js.map((j) => ({ jobId: j.jobId, area: j.area, name: j.name, vendor: j.vendor, sample: j.sample, hostLineCents: j.hostLineCents ?? 0, vendorOfferCents: j.vendorOfferCents ?? 0, paidDirect: j.paidDirect, state: j.state }))
      : (snap?.lines ?? []).map((l) => ({ jobId: null, area: l.area, name: l.name, vendor: l.displayName, sample: l.sample, hostLineCents: l.hostLineCents, vendorOfferCents: l.vendorOfferCents, paidDirect: l.paidDirect, state: "not asked" }));
    out.push({
      id: b.id,
      ref: b.ref,
      state: b.state,
      testRun: b.testRun,
      reviewDueText: b.reviewDueAt ? friendlyLocal(b.reviewDueAt, config) : null,
      partyDate: b.partyDate ? String(b.partyDate) : null,
      zip: b.zip,
      kids: b.kids,
      hostEmail: email,
      promisedText: b.promisedAt ? friendlyLocal(b.promisedAt, config) : null,
      holdUntilText: b.holdUntil ? friendlyLocal(b.holdUntil, config) : null,
      totalCents: snap?.totalCents ?? 0,
      collectedCents: snap?.collectedCents ?? 0,
      lines,
      payments: pays
        .filter((p) => p.bookingId === b.id)
        .map((p) => ({ id: p.id, kind: p.kind, payee: p.payee, amountCents: p.amountCents, dueText: friendlyLocal(p.dueAt, config), status: p.status, reference: p.reference, hostConfirmed: !!p.hostConfirmedAt })),
    });
  }
  return out;
}

const bookingDeps = () => ({ ...deps(), send: serverSenders(serverDb()) });

export async function approveBooking(bookingId: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  const r = await approvePackage(bookingDeps(), String(bookingId).slice(0, 64), actor);
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

/** Ends a test run at any stage (decisions 2026-12-22). Real families' bookings are refused. */
export async function cancelTestRunAction(bookingId: string): Promise<{ ok: boolean; error?: string; told?: number }> {
  const actor = await requireOps();
  const r = await cancelTestRun(bookingDeps(), String(bookingId).slice(0, 64), actor);
  return r.ok ? { ok: true, told: r.told } : { ok: false, error: r.reason };
}

export async function proSaidYes(jobId: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  const r = await confirmPro(bookingDeps(), String(jobId).slice(0, 64), actor);
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

export async function recordHostPayment(paymentId: string, reference: string, dollars: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  const cents = Math.round(Number(String(dollars).replace(/[$,\s]/g, "")) * 100);
  if (!Number.isFinite(cents)) return { ok: false, error: "Add the amount in dollars." };
  const r = await recordPayment(bookingDeps(), { paymentId: String(paymentId).slice(0, 64), reference: String(reference ?? ""), amountCents: cents, actor });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

export async function setProZelle(sheetId: string, zelle: string): Promise<void> {
  const actor = await requireOps();
  const db = serverDb();
  const [v] = await db.select({ id: vendors.id }).from(vendors).where(eq(vendors.sheetId, String(sheetId).slice(0, 20)));
  if (!v) return;
  await db.update(vendors).set({ zelle: String(zelle ?? "").trim().slice(0, 120) || null }).where(eq(vendors.id, v.id));
  await db.insert(opsAudit).values({ actor, action: "pro_zelle_set", entity: "vendor", entityId: v.id, detail: {} });
}

// ---------- New pros (pro review board) ----------

export type BoardRow = Omit<ReviewRow, "signedUpAt" | "submittedAt" | "lastActiveAt"> & { signedUpText: string; submittedText: string | null; lastActiveText: string };
const day = (d: Date) => friendlyLocal(d, config);

/** `blank`: /pro visits nobody answered, hidden from the board; `clearable` are older than a day. */
export type Board = { rows: BoardRow[]; blank: { total: number; clearable: number } };

export async function reviewBoard(): Promise<Board | null> {
  if (!(await me())) return null;
  const rows = await reviewList(serverDb());
  return {
    rows: rows.map(({ signedUpAt, submittedAt, lastActiveAt, ...r }) => ({ ...r, signedUpText: day(signedUpAt), submittedText: submittedAt ? day(submittedAt) : null, lastActiveText: day(lastActiveAt) })),
    blank: await blankDraftCount(serverDb(), systemClock),
  };
}

export async function clearBlankDraftsAction(): Promise<{ removed: number }> {
  const actor = await requireOps();
  return clearBlankDrafts({ db: serverDb(), clock: systemClock, media: vendorMedia() }, { actor });
}

export type ReviewPage = Omit<ReviewDetail, "signedUpAt" | "submittedAt" | "report" | "thread" | "changes"> & {
  changes: { id: string; kind: string; target: string; label: string; now: string; was: string; state: string; note: string | null; atText: string }[];
  signedUpText: string;
  submittedText: string | null;
  report: { overall: string; atText: string; checks: { name: string; result: string; evidence: string }[] } | null;
  thread: { id: string; atText: string; author: "founder" | "pro"; authorEmail: string | null; kind: string; body: string; documentId: string | null; sentVia: string[] }[];
  textsHeld: boolean;
  presets: { id: string; label: string; text: string }[];
  /** What Remove would do: delete for good (no jobs yet) or hide (has job history). */
  removal: RemovalMode | null;
};

export async function reviewPro(id: string): Promise<ReviewPage | null | "signin"> {
  if (!(await me())) return "signin";
  if (!/^[0-9a-f-]{36}$/.test(String(id))) return null;
  const d = await reviewDetail(serverDb(), id);
  if (!d) return null;
  const { signedUpAt, submittedAt, report, thread, changes, ...rest } = d;
  return {
    ...rest,
    changes: changes.map((c) => ({ id: c.id, kind: c.kind, target: c.target, label: c.label, now: c.now, was: c.was, state: c.state, note: c.note, atText: day(c.at) })),
    signedUpText: day(signedUpAt),
    submittedText: submittedAt ? day(submittedAt) : null,
    report: report ? { overall: report.overall, atText: day(report.at), checks: report.checks } : null,
    thread: thread.map(({ at, ...t }) => ({ ...t, atText: day(at) })),
    // Live texts and WhatsApp are held until they're set up; email always goes.
    textsHeld: process.env.SEND_MODE === "live",
    presets: PRESETS,
    removal: await removalPreview(serverDb(), id).then((r) => (r.ok ? r.mode : null)),
  };
}

const reviewDeps = () => ({ ...deps(), send: serverSenders(serverDb()) });

export async function askProAction(vendorId: string, ask: { presetId?: string; text?: string }): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  const presetId = ask?.presetId ? String(ask.presetId) : undefined;
  const r = await askPro(reviewDeps(), { vendorId: String(vendorId), actor, ...(presetId ? { presetId } : { text: String(ask?.text ?? "") }) });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

export async function approveProAction(vendorId: string, note: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  const r = await approvePro(reviewDeps(), { vendorId: String(vendorId), actor, note: String(note ?? "") });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

/** A photo a live pro added: the founder checked it, so clients may see it. */
export async function photoLooksFineAction(vendorId: string, photoId: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  const r = await photoLooksFine(reviewDeps(), { vendorId: String(vendorId), photoId: String(photoId), actor });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

/** A photo a live pro added that the founder won't show: removed, and the pro is told why. */
export async function photoNotApprovedAction(vendorId: string, photoId: string, note: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  const r = await photoNotApproved({ ...deps(), media: vendorMedia() }, { vendorId: String(vendorId), photoId: String(photoId), actor, note: String(note ?? "") });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

/** Approve or Not approved on one change an approved pro made to their profile (flow 05 "My profile"). */
export async function decideChangeAction(vendorId: string, editId: string, approve: boolean, note: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  if (!/^[0-9a-f-]{36}$/.test(String(vendorId)) || !/^[0-9a-f-]{36}$/.test(String(editId))) return { ok: false, error: "That change wasn't found." };
  const r = await decideChange({ ...deps(), media: vendorMedia() }, { vendorId: String(vendorId), editId: String(editId), approve: approve === true, note: String(note ?? ""), actor });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

export async function declineProAction(vendorId: string, note: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  const r = await declinePro(reviewDeps(), { vendorId: String(vendorId), actor, note: String(note ?? "") });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

export async function confirmPhoneAction(vendorId: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  if (!/^[0-9a-f-]{36}$/.test(String(vendorId))) return { ok: false, error: "That pro wasn't found." };
  const r = await confirmPhoneByCall(deps(), { vendorId, actor });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

export async function confirmPageAction(sourceId: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  if (!/^[0-9a-f-]{36}$/.test(String(sourceId))) return { ok: false, error: "That page wasn't found." };
  const r = await confirmPage(deps(), { sourceId, actor });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

export async function removeProAction(vendorId: string): Promise<{ ok: true; mode: RemovalMode; filesLeft: number } | { ok: false; error: string }> {
  const actor = await requireOps();
  const r = await removePro({ db: serverDb(), clock: systemClock, media: vendorMedia() }, { vendorId: String(vendorId), actor });
  return r.ok ? r : { ok: false, error: r.reason };
}

// ---------- workshops (/workshops sign-ups) ----------

export type OpsWorkshopSignup = {
  id: string;
  signedUpText: string;
  email: string;
  teach: string;
  city: string;
  source: string;
  utm: string;
  stage: string | null;
  blocker: string | null;
  venue: string | null;
  phone: string | null;
};

export async function workshopSignups(): Promise<OpsWorkshopSignup[] | null> {
  if (!(await me())) return null;
  const rows = await listWorkshopSignups(serverDb());
  return rows.map((r) => ({
    id: r.id,
    signedUpText: day(r.createdAt),
    email: r.email,
    teach: r.teach,
    city: r.city,
    source: r.source,
    utm: Object.entries(r.utm ?? {})
      .map(([k, v]) => `${k}=${v}`)
      .join(" "),
    stage: r.stage,
    blocker: r.blocker,
    venue: r.venue,
    phone: r.phone,
  }));
}

// ---------- parents' waitlist (/waitlist sign-ups) ----------

export type OpsWaitlistEntry = HostWaitlistView;

export async function hostWaitlist(): Promise<OpsWaitlistEntry[] | null> {
  if (!(await me())) return null;
  return (await listHostWaitlist(serverDb())).map((r) => hostWaitlistView(r, day));
}

// ---------- package review: the founder checks Mia's pick before the parent sees it ----------

const pkgReviewDeps = () => ({ ...deps(), send: serverSenders(serverDb()), includeSample: sampleProsAllowed() });

export async function bookingReview(bookingId: string): Promise<ReviewView | null | "signin"> {
  if (!(await me())) return "signin";
  return reviewView(pkgReviewDeps(), String(bookingId ?? "").slice(0, 64));
}

export async function changeBookingPro(input: { bookingId: string; area: string; pkgId: string | null; version: number; reasons: string[]; note: string }): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  if (!(CATEGORIES as readonly string[]).includes(input.area) || !Number.isInteger(input.version)) return { ok: false, error: "That didn't work." };
  const r = await changePro(pkgReviewDeps(), {
    bookingId: String(input.bookingId).slice(0, 64),
    area: input.area as Category,
    pkgId: input.pkgId === null ? null : String(input.pkgId).slice(0, 64),
    expectedVersion: input.version,
    reasons: Array.isArray(input.reasons) ? input.reasons.map(String).slice(0, 10) : [],
    note: String(input.note ?? "").slice(0, 500),
    actor,
  });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

export async function approvePackageForHost(bookingId: string, version: number, note: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  const r = await approveForHost(pkgReviewDeps(), { bookingId: String(bookingId).slice(0, 64), expectedVersion: Number(version), actor, note: String(note ?? "").slice(0, 500) });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

/** Flow 10: OK a pro's quote that's above their public prices (hard rule 11), logged. */
export async function okQuote(requestId: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  const id = String(requestId ?? "").slice(0, 64);
  const r = await okQuotePrice({ db: serverDb(), clock: systemClock }, { requestId: id, actor });
  if (r.ok) {
    await serverDb().insert(opsAudit).values({ actor, action: "quote_price_ok", entity: "quote_request", entityId: id, detail: {} });
    const [q] = await serverDb().select({ bookingId: quoteRequests.bookingId, area: quoteRequests.area }).from(quoteRequests).where(eq(quoteRequests.id, id));
    if (q) await applyQuotePick(pkgReviewDeps(), q.bookingId, q.area);
  }
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

/** Flow 10 part 3: put one pro's answer for one picture on the package line instead of Mia's pick. */
export async function putQuoteInPackage(input: { bookingId: string; requestId: string; photoId: string; version: number }): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  const s = (x: unknown) => String(x ?? "").slice(0, 64);
  if (!Number.isInteger(input?.version)) return { ok: false, error: "That didn't work." };
  const r = await chooseQuoteForLine(pkgReviewDeps(), { bookingId: s(input.bookingId), requestId: s(input.requestId), photoId: s(input.photoId), expectedVersion: input.version, actor });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

// ---------- pro levels and tags, per category ----------

export async function setServiceLevel(serviceId: string, level: string | null): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  if (level !== null && !(PRO_LEVELS as readonly string[]).includes(level)) return { ok: false, error: "Pick a level." };
  const db = serverDb();
  const [row] = await db.update(vendorServices).set({ level: level as ProLevel | null }).where(eq(vendorServices.id, String(serviceId).slice(0, 64))).returning({ id: vendorServices.id, vendorId: vendorServices.vendorId, category: vendorServices.category });
  if (!row) return { ok: false, error: "No such service." };
  await db.insert(opsAudit).values({ actor, action: "pro_level", entity: "vendor", entityId: row.vendorId, detail: { category: row.category, level } });
  return { ok: true };
}

export async function setServiceTags(serviceId: string, tags: string[]): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  const clean = cleanTags(Array.isArray(tags) ? tags.map(String) : []);
  const db = serverDb();
  const [row] = await db.update(vendorServices).set({ tags: clean }).where(eq(vendorServices.id, String(serviceId).slice(0, 64))).returning({ id: vendorServices.id, vendorId: vendorServices.vendorId, category: vendorServices.category });
  if (!row) return { ok: false, error: "No such service." };
  await db.insert(opsAudit).values({ actor, action: "pro_tags", entity: "vendor", entityId: row.vendorId, detail: { category: row.category, tags: clean } });
  return { ok: true };
}

export interface ProServiceTags {
  id: string;
  category: string;
  level: string | null;
  tags: string[];
}

/** A pro's categories with the founder's level and tags, for the pro pages in /ops. */
export async function proServiceTags(vendorId: string): Promise<ProServiceTags[] | null> {
  if (!(await me())) return null;
  const rows = await serverDb()
    .select({ id: vendorServices.id, category: vendorServices.category, level: vendorServices.level, tags: vendorServices.tags })
    .from(vendorServices)
    .where(eq(vendorServices.vendorId, String(vendorId).slice(0, 64)));
  return rows;
}

// ---------- chats (flow 09, decisions 2026-12-21) ----------

type Texted<T> = { [K in keyof T]: T[K] extends Date ? string : T[K] extends Date | null ? string | null : T[K] };
const when = (d: Date) => friendlyLocal(d, config);
const lineView = (l: ChatLine) => ({ ...l, at: when(l.at) });
export type OpsChatLine = ReturnType<typeof lineView>;

export type OpsHostChatRow = Texted<HostChatRow>;
export type OpsHostChat = Omit<HostChat, "lines"> & { lines: OpsChatLine[] };
export type OpsProChatRow = Texted<ProChatRow>;
export type OpsJobAsk = Omit<Texted<JobAskLog>, "steps"> & { steps: Texted<JobAskLog["steps"][number]>[] };
export type OpsProChat = Omit<ProChat, "lines" | "asks"> & { lines: OpsChatLine[]; asks: OpsJobAsk[] };

export async function hostChats(query: string): Promise<OpsHostChatRow[] | null> {
  if (!(await me())) return null;
  const rows = await listHostChats(serverDb(), config, String(query ?? "").slice(0, 100));
  return rows.map((r) => ({ ...r, startedAt: when(r.startedAt), lastAt: when(r.lastAt) }));
}

export async function hostChatDetail(sessionId: string): Promise<OpsHostChat | null | "signin"> {
  if (!(await me())) return "signin";
  if (!UUID.test(String(sessionId))) return null;
  const c = await hostChat(serverDb(), config, sessionId);
  return c && { ...c, lines: c.lines.map(lineView) };
}

export async function proChats(query: string): Promise<OpsProChatRow[] | null> {
  if (!(await me())) return null;
  const rows = await listProChats(serverDb(), String(query ?? "").slice(0, 100));
  return rows.map((r) => ({ ...r, lastAt: r.lastAt ? when(r.lastAt) : null }));
}

export async function proChatDetail(vendorId: string): Promise<OpsProChat | null | "signin"> {
  if (!(await me())) return "signin";
  if (!UUID.test(String(vendorId))) return null;
  const c = await proChat(serverDb(), config, vendorId);
  return (
    c && {
      ...c,
      lines: c.lines.map(lineView),
      asks: c.asks.map((a) => ({
        ...a,
        sentAt: when(a.sentAt),
        replyBy: when(a.replyBy),
        confirmedAt: a.confirmedAt ? when(a.confirmedAt) : null,
        steps: a.steps.map((s) => ({ ...s, at: when(s.at) })),
      })),
    }
  );
}

// ---------- job asks wait for the founder (decisions 2026-12-21) ----------

const asksDeps = () => ({ ...pkgReviewDeps(), ...quoteMia(serverDb()) });
const AREAS: readonly string[] = ["decor", "cake"];
const SIZE_KEYS: readonly string[] = ["backdrop_cents", "full_cents", "cake_cents"];

export type OpsAskPlan = Omit<AskPlan, "readyAt" | "autoSendAt" | "sentAt" | "areas"> & {
  readyText: string | null;
  autoSendText: string | null;
  sentText: string | null;
  areas: (AskPlan["areas"][number] & { addable: { vendorId: string; name: string; level: string | null; sample: boolean }[] })[];
};
export type OpsPlannedAsk = PlannedAsk;

export async function jobAsks(bookingId: string): Promise<OpsAskPlan | null | "signin"> {
  if (!(await me())) return "signin";
  const id = String(bookingId ?? "").slice(0, 64);
  if (!UUID.test(id)) return null;
  const d = asksDeps();
  const p = await askPlan(d, id);
  if (!p.readyAt && !p.areas.some((a) => a.asks.length)) return null;
  const areas = await Promise.all(p.areas.map(async (a) => ({ ...a, addable: p.waiting ? await addablePros(d, id, a.area) : [] })));
  const { readyAt, autoSendAt, sentAt, ...rest } = p;
  return { ...rest, areas, readyText: readyAt ? when(readyAt) : null, autoSendText: autoSendAt ? when(autoSendAt) : null, sentText: sentAt ? when(sentAt) : null };
}

export async function sendJobAsks(bookingId: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  const r = await sendAsks(asksDeps(), String(bookingId ?? "").slice(0, 64), actor);
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

export async function changeJobAskPrice(input: { requestId: string; key: string; dollars: string; note: string }): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  if (!SIZE_KEYS.includes(String(input?.key))) return { ok: false, error: "That didn't work." };
  const dollars = Number(String(input.dollars ?? "").replace(/[$,\s]/g, ""));
  if (!Number.isFinite(dollars)) return { ok: false, error: "Please enter a price, like 450." };
  const r = await setAskPrice(asksDeps(), { requestId: String(input.requestId).slice(0, 64), key: input.key as "full_cents", cents: Math.round(dollars * 100), note: String(input.note ?? "").slice(0, 200), actor });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

export async function removeJobAsk(requestId: string, note: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  const r = await removeAsk(asksDeps(), { requestId: String(requestId ?? "").slice(0, 64), note: String(note ?? "").slice(0, 200), actor });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

export async function addJobAsk(input: { bookingId: string; area: string; vendorId: string }): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  if (!AREAS.includes(String(input?.area))) return { ok: false, error: "That didn't work." };
  const r = await addAsk(asksDeps(), { bookingId: String(input.bookingId).slice(0, 64), area: input.area as PhotoArea, vendorId: String(input.vendorId).slice(0, 64), actor });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

export async function setJobAskNote(input: { bookingId: string; area: string; note: string }): Promise<{ ok: boolean; error?: string }> {
  const actor = await requireOps();
  if (!AREAS.includes(String(input?.area))) return { ok: false, error: "That didn't work." };
  const r = await setAskNote(asksDeps(), { bookingId: String(input.bookingId).slice(0, 64), area: input.area as PhotoArea, note: String(input.note ?? "").slice(0, 600), actor });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}
