// Drizzle definitions matching supabase/migrations. The SQL migrations are the source of truth;
// integration tests run against the migrated database, so a mismatch fails there.
import { boolean, date, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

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
  costCents: integer("cost_cents"),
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
