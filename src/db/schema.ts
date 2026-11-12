// Drizzle definitions matching supabase/migrations. The SQL migrations are the source of truth;
// integration tests run against the migrated database, so a mismatch fails there.
import { boolean, date, doublePrecision, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const version = () => integer("version").notNull().default(0);

export const hosts = pgTable("hosts", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  name: text("name"),
  email: text("email"),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  phone: text("phone"),
  zip: text("zip"),
  source: text("source"),
});

export const vendors = pgTable("vendors", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  displayName: text("display_name"),
  onboardingState: text("onboarding_state").notNull().default("STARTED"),
  version: version(),
});

export const bookings = pgTable("bookings", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  hostId: uuid("host_id").references(() => hosts.id),
  partyDate: date("party_date"),
  venueStatus: text("venue_status", { enum: ["booked", "tentative", "pending"] }).notNull().default("pending"),
  state: text("state").notNull().default("INTAKE"),
  version: version(),
  zip: text("zip"),
  occasion: text("occasion", { enum: ["birthday", "baby_shower", "other"] }),
  timeOfDay: text("time_of_day", { enum: ["morning", "afternoon", "evening"] }),
  kids: integer("kids"),
  adults: integer("adults"),
  budgetCents: integer("budget_cents"),
  theme: text("theme"),
  brief: jsonb("brief").$type<Record<string, unknown>>().notNull().default({}),
  intakeCompletedAt: timestamp("intake_completed_at", { withTimezone: true }),
});

export const jobs = pgTable("jobs", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id),
  category: text("category").notNull(),
  state: text("state").notNull().default("OPEN"),
  version: version(),
});

export const vendorRequests = pgTable("vendor_requests", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  jobId: uuid("job_id").notNull().references(() => jobs.id),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id),
  state: text("state").notNull().default("ASKED"),
  version: version(),
});

export const photoChecks = pgTable("photo_checks", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  jobId: uuid("job_id").notNull().references(() => jobs.id),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id),
  state: text("state").notNull().default("AWAITING_VENDOR"),
  version: version(),
});

export const transitions = pgTable("transitions", {
  id: id(),
  createdAt: createdAt(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  entity: text("entity").notNull(),
  entityId: uuid("entity_id").notNull(),
  fromState: text("from_state").notNull(),
  toState: text("to_state").notNull(),
  actor: text("actor").notNull(),
  reason: text("reason"),
  forced: boolean("forced").notNull().default(false),
  payload: jsonb("payload"),
});

export const scheduledJobs = pgTable("scheduled_jobs", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  kind: text("kind").notNull(),
  entity: text("entity"),
  entityId: uuid("entity_id"),
  runAt: timestamp("run_at", { withTimezone: true }).notNull(),
  payload: jsonb("payload"),
  state: text("state", { enum: ["pending", "running", "done", "cancelled", "failed"] }).notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(5),
  lastError: text("last_error"),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  doneAt: timestamp("done_at", { withTimezone: true }),
});

export const messages = pgTable("messages", {
  id: id(),
  createdAt: createdAt(),
  thread: text("thread").notNull(),
  direction: text("direction", { enum: ["in", "out"] }).notNull(),
  channel: text("channel", { enum: ["web", "whatsapp", "sms", "email"] }).notNull(),
  template: text("template"),
  toAddress: text("to_address"),
  subject: text("subject"),
  body: text("body").notNull(),
  mode: text("mode", { enum: ["log", "live"] }).notNull(),
});

export const modelCalls = pgTable("model_calls", {
  id: id(),
  createdAt: createdAt(),
  role: text("role").notNull(),
  task: text("task").notNull(),
  model: text("model").notNull(),
  inputHash: text("input_hash").notNull(),
  latencyMs: integer("latency_ms"),
  tokensIn: integer("tokens_in"),
  tokensOut: integer("tokens_out"),
  costCents: doublePrecision("cost_cents"),
  passedValidation: boolean("passed_validation"),
  error: text("error"),
});

export const modelConfig = pgTable("model_config", {
  roleTask: text("role_task").primaryKey(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  provider: text("provider").notNull(),
  modelId: text("model_id").notNull(),
  effort: text("effort"),
  fallback: text("fallback"),
  rolloutPct: integer("rollout_pct").notNull().default(100),
});

export const waitlist = pgTable("waitlist", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  kind: text("kind", { enum: ["host", "vendor"] }).notNull(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  city: text("city"),
  cityOther: text("city_other"),
  partyMonth: text("party_month"),
  businessName: text("business_name"),
  vendorCategories: text("vendor_categories").array(),
  link: text("link"),
  source: text("source", { enum: ["qr", "social", "direct"] }).notNull().default("direct"),
  utm: jsonb("utm").$type<Record<string, string>>().notNull().default({}),
  consentMarketing: boolean("consent_marketing").notNull().default(false),
});

export const intakeSessions = pgTable("intake_sessions", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id),
  hostId: uuid("host_id").references(() => hosts.id),
  source: text("source").notNull().default("direct"),
  utm: jsonb("utm").$type<Record<string, string>>().notNull().default({}),
  device: text("device", { enum: ["phone", "desktop"] }),
  earlySaveDone: boolean("early_save_done").notNull().default(false),
  lastActiveAt: timestamp("last_active_at", { withTimezone: true }).notNull().defaultNow(),
});

export const funnelEvents = pgTable("funnel_events", {
  id: id(),
  createdAt: createdAt(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  sessionId: uuid("session_id").notNull(),
  bookingId: uuid("booking_id"),
  hostId: uuid("host_id"),
  event: text("event").notNull(),
  step: text("step"),
  screen: text("screen"),
  props: jsonb("props").$type<Record<string, unknown>>().notNull().default({}),
  source: text("source", { enum: ["server", "client"] }).notNull(),
  device: text("device"),
});

export const emailCodes = pgTable("email_codes", {
  id: id(),
  createdAt: createdAt(),
  email: text("email").notNull(),
  codeHash: text("code_hash").notNull(),
  ip: text("ip"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  invalidatedAt: timestamp("invalidated_at", { withTimezone: true }),
});

export const hostSessions = pgTable("host_sessions", {
  id: id(),
  createdAt: createdAt(),
  hostId: uuid("host_id").notNull().references(() => hosts.id),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

export const magicLinks = pgTable("magic_links", {
  id: id(),
  createdAt: createdAt(),
  purpose: text("purpose", { enum: ["invite", "resume"] }).notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  email: text("email").notNull(),
  hostId: uuid("host_id").references(() => hosts.id),
  intakeSessionId: uuid("intake_session_id").references(() => intakeSessions.id),
  prefill: jsonb("prefill").$type<Record<string, string>>().notNull().default({}),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
});

export const venues = pgTable("venues", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  name: text("name").notNull(),
  type: text("type"),
  area: text("area"),
  zip: text("zip"),
  indoorOutdoor: text("indoor_outdoor"),
  phone: text("phone"),
  bookingLink: text("booking_link"),
  notes: text("notes"),
  source: text("source", { enum: ["curated", "web"] }).notNull().default("web"),
  sourceUrl: text("source_url"),
  foundAt: timestamp("found_at", { withTimezone: true }),
});

export const opsFlags = pgTable("ops_flags", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  kind: text("kind").notNull(),
  entity: text("entity"),
  entityId: uuid("entity_id"),
  note: text("note"),
  status: text("status", { enum: ["open", "done"] }).notNull().default("open"),
});
