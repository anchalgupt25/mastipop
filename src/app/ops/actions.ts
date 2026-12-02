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
import { systemClock } from "@/time";

const OPS_COOKIE = "mp_ops";
const MAX_FILE = 1_000_000;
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

export async function getPro(sheetId: string): Promise<{ pro: SheetPro; options: (SheetOption & { pkgId: string })[]; sample: boolean } | null> {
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
