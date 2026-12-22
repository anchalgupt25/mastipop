// Drizzle definitions matching supabase/migrations. The SQL migrations are the source of truth;
// integration tests run against the migrated database, so a mismatch fails there.
import { boolean, date, doublePrecision, integer, jsonb, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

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
  /** Saved from a test run (decisions 2026-12-22): may plan while planning is off for the public. */
  testerSince: timestamp("tester_since", { withTimezone: true }),
});

export const vendors = pgTable("vendors", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  displayName: text("display_name"),
  onboardingState: text("onboarding_state").notNull().default("STARTED"),
  version: version(),
  legalName: text("legal_name"),
  businessName: text("business_name"),
  contactName: text("contact_name"),
  phone: text("phone"),
  phoneVerifiedAt: timestamp("phone_verified_at", { withTimezone: true }),
  email: text("email"),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  /** Step 0e: the email they gave early, unconfirmed and not unique. Becomes `email` once a code to it is confirmed. */
  contactEmail: text("contact_email"),
  city: text("city"),
  homeZip: text("home_zip"),
  /** Makeup and hair pros: their place, where clients come. Host sees it only after booking. */
  studioAddress: text("studio_address"),
  bio: text("bio"),
  story: text("story"),
  experience: text("experience"),
  motivations: text("motivations").array().notNull().default([]),
  eventsDone: text("events_done").array(),
  categories: text("categories").array().notNull().default([]),
  serviceArea: jsonb("service_area").$type<{ cities?: string[]; miles?: number; note?: string }>(),
  travelFeeRule: jsonb("travel_fee_rule").$type<{ free_cities?: string[]; free_miles?: number; fee_outside_cents?: number; note?: string }>(),
  weekends: jsonb("weekends").$type<{ sat: boolean; sun: boolean }>(),
  ageConfirmedAt: timestamp("age_confirmed_at", { withTimezone: true }),
  whatsappOptInAt: timestamp("whatsapp_opt_in_at", { withTimezone: true }),
  /** How the pro wants job alerts and messages (asked at the end of sign-up). */
  contactChannel: text("contact_channel", { enum: ["sms", "whatsapp"] }),
  /** Local only: test pros hidden from the New pros board by `pnpm db:clean-test-pros`. */
  testData: boolean("test_data").notNull().default(false),
  jobAlertsOkAt: timestamp("job_alerts_ok_at", { withTimezone: true }),
  whatsappOptIn: boolean("whatsapp_opt_in"),
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  termsVersion: text("terms_version"),
  bakerPermit: text("baker_permit", { enum: ["cfo_class_a", "cfo_class_b", "retail_permit", "none"] }),
  categoryAnswers: jsonb("category_answers").$type<Record<string, unknown>>().notNull().default({}),
  sourceChoice: text("source_choice"),
  onboardingFlags: jsonb("onboarding_flags").$type<Record<string, boolean | string>>().notNull().default({}),
  waitlistedAt: timestamp("waitlisted_at", { withTimezone: true }),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  idCheckedAt: timestamp("id_checked_at", { withTimezone: true }),
  idCheckedBy: text("id_checked_by"),
  notes: text("notes"),
  lastActiveAt: timestamp("last_active_at", { withTimezone: true }).notNull().defaultNow(),
  /** Local and test seed only: a made-up pro for demos. */
  sample: boolean("sample").notNull().default(false),
  /** The rate-card workbook's Vendor ID, for pros added in /ops. */
  sheetId: text("sheet_id"),
  sheetCategory: text("sheet_category"),
  openToCustom: boolean("open_to_custom"),
  /** Payout Zelle. Host side: only a Class A baker's, only on Pay your baker after booking. */
  zelle: text("zelle"),
  /** Founding pro: no commission on parties booked before this local date. Set once, at approval. */
  foundingUntil: date("founding_until"),
  /** Removed in /ops with job history: hidden everywhere, contact details wiped (src/ops/remove-pro.ts). */
  removedAt: timestamp("removed_at", { withTimezone: true }),
  removedBy: text("removed_by"),
  /** The private jobs feed link (flow 11): only its hash. */
  calendarFeedHash: text("calendar_feed_hash"),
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
  heldAt: timestamp("held_at", { withTimezone: true }),
  heldVersion: integer("held_version"),
  promisedAt: timestamp("promised_at", { withTimezone: true }),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  holdUntil: timestamp("hold_until", { withTimezone: true }),
  bookedAt: timestamp("booked_at", { withTimezone: true }),
  ref: text("ref"),
  /** Founder review before the parent sees the package (decisions 2026-12-10). */
  reviewStartedAt: timestamp("review_started_at", { withTimezone: true }),
  reviewDueAt: timestamp("review_due_at", { withTimezone: true }),
  packageApprovedAt: timestamp("package_approved_at", { withTimezone: true }),
  packageApprovedBy: text("package_approved_by"),
  /** Founder approves job asks (decisions 2026-12-21). */
  asksReadyAt: timestamp("asks_ready_at", { withTimezone: true }),
  asksAutoSendAt: timestamp("asks_auto_send_at", { withTimezone: true }),
  asksSentAt: timestamp("asks_sent_at", { withTimezone: true }),
  asksSentBy: text("asks_sent_by"),
  /** Planned through a private tester link (decisions 2026-12-22): labelled everywhere, cancellable, left out of reports. */
  testRun: boolean("test_run").notNull().default(false),
});

export const jobs = pgTable("jobs", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id),
  category: text("category").notNull(),
  state: text("state").notNull().default("OPEN"),
  version: version(),
  vendorId: uuid("vendor_id").references(() => vendors.id),
  vendorPackageId: uuid("vendor_package_id"),
  name: text("name"),
  hostLineCents: integer("host_line_cents"),
  vendorOfferCents: integer("vendor_offer_cents"),
  paidDirect: boolean("paid_direct").notNull().default(false),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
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

/** /workshops sign-ups (supabase/migrations/20261207000000_workshops_signups.sql). */
export const workshopSignups = pgTable("workshop_signups", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  email: text("email").notNull(),
  teach: text("teach").notNull(),
  city: text("city").notNull(),
  source: text("source").notNull().default("direct"),
  utm: jsonb("utm").$type<Record<string, string>>().notNull().default({}),
  stage: text("stage"),
  blocker: text("blocker"),
  venue: text("venue"),
  phone: text("phone"),
  detailsAt: timestamp("details_at", { withTimezone: true }),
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

/** Single-use links back to a pro's own draft (the one onboarding reminder). Only hashes are stored. */
export const vendorLinks = pgTable("vendor_links", {
  id: id(),
  createdAt: createdAt(),
  vendorId: uuid("vendor_id")
    .notNull()
    .references(() => vendors.id, { onDelete: "cascade" }),
  purpose: text("purpose", { enum: ["resume", "quote"] }).notNull(),
  /** A quote link opens that request after signing in (only /pro/quote/<id>). */
  redirectTo: text("redirect_to"),
  tokenHash: text("token_hash").notNull().unique(),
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

// ---------- slice 2: vendor onboarding and sign-in ----------

export const vendorSources = pgTable("vendor_sources", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id),
  kind: text("kind", { enum: ["instagram", "facebook", "website", "ratecard", "photos", "chat"] }).notNull(),
  urlOrFile: text("url_or_file"),
  readAt: timestamp("read_at", { withTimezone: true }),
  ownerCheckedAt: timestamp("owner_checked_at", { withTimezone: true }),
  ownerCheckedBy: text("owner_checked_by"),
  extractedJson: jsonb("extracted_json"),
  status: text("status", { enum: ["queued", "read", "failed", "not_needed"] }).notNull().default("queued"),
});

export const vendorServices = pgTable("vendor_services", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id),
  category: text("category", { enum: ["decor", "activity", "photography", "cake", "return_gift", "rental", "makeup", "hair"] }).notNull(),
  subtype: text("subtype"),
  includes: jsonb("includes"),
  ages: jsonb("ages").$type<{ min?: number; max?: number }>(),
  maxKids: integer("max_kids"),
  durationMin: integer("duration_min"),
  leadTimeDays: integer("lead_time_days"),
  themeable: boolean("themeable"),
  openToCustom: jsonb("open_to_custom"),
  returnGift: jsonb("return_gift"),
  specialties: text("specialties").array(),
  wantToTry: text("want_to_try").array(),
  /** Step 1d: ages per activity (keyed by SPECIALTIES id or their words); null = skipped. */
  /** Step 1t (activities): {kids_seating: pro_brings · venue_provides, seating_costs_more?}. */
  venueNeeds: jsonb("venue_needs").$type<{ kids_seating?: "pro_brings" | "venue_provides"; seating_costs_more?: boolean }>(),
  activityAges: jsonb("activity_ages").$type<Record<string, { safe_min: number; best_min: number; best_max: number } | null>>().notNull().default({}),
  status: text("status", { enum: ["draft", "confirmed", "new_needs_trial"] }).notNull().default("draft"),
  /** Founder's level for this pro in this category (decisions 2026-12-10). Breaks ties in the builder. */
  level: text("level", { enum: ["premium", "standard", "budget", "trial"] }),
  /** Founder's tags, "type:word" (style, price, best_for, note). Never shown to hosts or pros. */
  tags: text("tags").array().notNull().default([]),
});

export const vendorPackages = pgTable("vendor_packages", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  serviceId: uuid("service_id").notNull().references(() => vendorServices.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  tier: text("tier", { enum: ["simple", "standard", "premium", "grand"] }),
  includes: text("includes"),
  priceRule: text("price_rule", { enum: ["flat", "tiered", "per_head", "hourly"] }).notNull(),
  baseCents: integer("base_cents"),
  capKids: integer("cap_kids"),
  extraPerKidCents: integer("extra_per_kid_cents"),
  rateCents: integer("rate_cents"),
  minHours: numeric("min_hours", { precision: 4, scale: 2, mode: "number" }),
  publicPriceCents: integer("public_price_cents"),
  /** Activities, when bringing kids' tables and chairs costs more (step 1t): the extra, in cents. */
  seatingExtraCents: integer("seating_extra_cents"),
  extras: text("extras"),
  themeable: boolean("themeable"),
  leadTimeDays: integer("lead_time_days"),
  lookDefining: boolean("look_defining").notNull().default(false),
  source: text("source", { enum: ["chat", "ratecard", "import", "ops"] }).notNull().default("chat"),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  specialties: text("specialties").array().notNull().default([]),
  sheetCategory: text("sheet_category"),
  agesText: text("ages_text"),
  durationMin: integer("duration_min"),
  photoLinks: text("photo_links").array().notNull().default([]),
  photosOk: boolean("photos_ok").notNull().default(false),
  notes: text("notes"),
});

export const portfolioItems = pgTable("portfolio_items", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id),
  serviceId: uuid("service_id").references(() => vendorServices.id, { onDelete: "set null" }),
  storagePath: text("storage_path").notNull(),
  contentType: text("content_type").notNull(),
  sha256: text("sha256").notNull(),
  source: text("source", { enum: ["upload", "import", "live_capture"] }).notNull().default("upload"),
  tags: jsonb("tags").$type<{ setup?: string; kind?: string }>(),
  qualityScore: integer("quality_score"),
  reverseSearch: jsonb("reverse_search"),
  facesBlurred: boolean("faces_blurred").notNull().default(false),
  confirmedOwnWorkAt: timestamp("confirmed_own_work_at", { withTimezone: true }),
  removedAt: timestamp("removed_at", { withTimezone: true }),
  /** Added after approval: waits for the founder's check before clients see it. */
  needsCheckAt: timestamp("needs_check_at", { withTimezone: true }),
});

export const vendorDocuments = pgTable("vendor_documents", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id),
  kind: text("kind", { enum: ["cfo_class_a", "cfo_class_b", "retail_permit", "insurance", "other"] }).notNull(),
  storagePath: text("storage_path").notNull(),
  contentType: text("content_type").notNull(),
  validUntil: date("valid_until"),
  verifiedBy: text("verified_by"),
});

export const prevettingReports = pgTable("prevetting_reports", {
  id: id(),
  createdAt: createdAt(),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id),
  checks: jsonb("checks").$type<{ name: string; result: "pass" | "flag" | "fail"; evidence: string }[]>().notNull(),
  overall: text("overall", { enum: ["pass", "review", "not_yet"] }).notNull(),
});

export const vendorCodes = pgTable("vendor_codes", {
  id: id(),
  createdAt: createdAt(),
  channel: text("channel", { enum: ["sms", "email"] }).notNull(),
  destination: text("destination").notNull(),
  purpose: text("purpose", { enum: ["signin", "verify"] }).notNull(),
  vendorId: uuid("vendor_id").references(() => vendors.id),
  codeHash: text("code_hash"),
  ip: text("ip"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  invalidatedAt: timestamp("invalidated_at", { withTimezone: true }),
});

export const authDevices = pgTable("auth_devices", {
  id: id(),
  createdAt: createdAt(),
  userKind: text("user_kind", { enum: ["vendor", "host"] }).notNull(),
  userId: uuid("user_id").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  deviceFingerprint: text("device_fingerprint"),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

export const packageSnapshots = pgTable("package_snapshots", {
  id: id(),
  createdAt: createdAt(),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id),
  version: integer("version").notNull(),
  lines: jsonb("lines").$type<unknown[]>().notNull(),
  alternatives: jsonb("alternatives").$type<Record<string, unknown>>().notNull().default({}),
  leftOut: jsonb("left_out").$type<unknown[]>().notNull().default([]),
  /** Flow 10: add-ons offered switched off (photography). */
  addOns: jsonb("add_ons").$type<unknown[]>().notNull().default([]),
  totalCents: integer("total_cents").notNull(),
  collectedByMastipopCents: integer("collected_by_mastipop_cents").notNull(),
  paidDirectCents: integer("paid_direct_cents").notNull().default(0),
  feeCents: integer("fee_cents").notNull().default(0),
  budgetCents: integer("budget_cents"),
  budgetFirm: boolean("budget_firm"),
});

export const opsAudit = pgTable("ops_audit", {
  id: id(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: uuid("entity_id"),
  detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
});

export const payments = pgTable("payments", {
  id: id(),
  createdAt: createdAt(),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id),
  jobId: uuid("job_id").references(() => jobs.id),
  kind: text("kind", { enum: ["deposit", "pre_party", "party_day", "direct", "refund"] }).notNull(),
  payee: text("payee", { enum: ["mastipop", "vendor_direct"] }).notNull(),
  amountCents: integer("amount_cents").notNull(),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  method: text("method", { enum: ["zelle_manual", "stripe"] }).notNull().default("zelle_manual"),
  status: text("status", { enum: ["due", "received", "refunded", "failed"] }).notNull().default("due"),
  reference: text("reference"),
  receivedAt: timestamp("received_at", { withTimezone: true }),
  recordedBy: text("recorded_by"),
  hostConfirmedAt: timestamp("host_confirmed_at", { withTimezone: true }),
  vendorConfirmedAt: timestamp("vendor_confirmed_at", { withTimezone: true }),
  note: text("note"),
});

/** The review thread on the founder's New pros board: questions, the pro's replies, approve and decline. */
export const vendorReviewNotes = pgTable("vendor_review_notes", {
  id: id(),
  createdAt: createdAt(),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id),
  author: text("author", { enum: ["founder", "pro"] }).notNull(),
  authorEmail: text("author_email"),
  kind: text("kind", { enum: ["question", "reply", "approved", "declined", "message", "photos", "change", "change_decided"] }).notNull(),
  body: text("body").notNull(),
  documentId: uuid("document_id").references(() => vendorDocuments.id),
  sentVia: text("sent_via").array().notNull().default([]),
});

// A pro's change to their approved profile, waiting for the founder (flow 05 "My profile").
export const PROFILE_EDIT_KINDS = ["field", "specialties", "activity_ages", "kids_seating", "package", "package_remove", "links"] as const;
export type ProfileEditKind = (typeof PROFILE_EDIT_KINDS)[number];

export const vendorProfileEdits = pgTable("vendor_profile_edits", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id),
  kind: text("kind", { enum: PROFILE_EDIT_KINDS }).notNull(),
  target: text("target").notNull().default(""),
  proposed: jsonb("proposed").$type<unknown>().notNull(),
  previous: jsonb("previous").$type<unknown>(),
  state: text("state", { enum: ["PENDING", "APPROVED", "DECLINED", "WITHDRAWN"] }).notNull().default("PENDING"),
  version: version(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decidedBy: text("decided_by"),
  note: text("note"),
});

// Pro calendar (flow 11): busy days and parts of days, from the app, Google or the founder.
export const DAY_PARTS = ["morning", "afternoon", "evening"] as const;
export type DayPart = (typeof DAY_PARTS)[number];

export const vendorCalendar = pgTable("vendor_calendar", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id),
  day: date("day").notNull(),
  source: text("source", { enum: ["app", "google", "founder"] }).notNull(),
  parts: text("parts", { enum: DAY_PARTS }).array().notNull(),
});

export const vendorCalendarLinks = pgTable("vendor_calendar_links", {
  vendorId: uuid("vendor_id").primaryKey().references(() => vendors.id),
  provider: text("provider", { enum: ["google"] }).notNull().default("google"),
  refreshTokenEnc: text("refresh_token_enc").notNull(),
  connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  lastError: text("last_error"),
});

// Slice 10: invites and guest RSVP (flow 04).
export const INVITE_COLOURS = ["pink", "marigold", "mint", "sky"] as const;
export type InviteColour = (typeof INVITE_COLOURS)[number];

export const invites = pgTable("invites", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  bookingId: uuid("booking_id").notNull().unique().references(() => bookings.id),
  slug: text("slug").notNull().unique(),
  headline: text("headline").notNull(),
  message: text("message").notNull(),
  fromLine: text("from_line").notNull(),
  colour: text("colour", { enum: INVITE_COLOURS }).notNull().default("pink"),
  themeSnapshot: text("theme_snapshot"),
  startTime: text("start_time").notNull(),
  endTime: text("end_time"),
  rsvpBy: date("rsvp_by").notNull(),
  designApprovedAt: timestamp("design_approved_at", { withTimezone: true }),
  createdBeforeBooking: boolean("created_before_booking").notNull().default(false),
  version: version(),
});

export const rsvps = pgTable("rsvps", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  inviteId: uuid("invite_id").notNull().references(() => invites.id, { onDelete: "cascade" }),
  guestName: text("guest_name").notNull(),
  response: text("response", { enum: ["yes", "maybe", "no"] }).notNull(),
  adults: integer("adults").notNull().default(0),
  kids: integer("kids").notNull().default(0),
  allergies: text("allergies"),
  note: text("note"),
  source: text("source", { enum: ["link", "host_entered"] }).notNull().default("link"),
  editTokenHash: text("edit_token_hash").unique(),
  removedAt: timestamp("removed_at", { withTimezone: true }),
});

/** Flow 04: guests the host added by number, each with a personal link the host sends themselves. */
export const inviteGuests = pgTable("invite_guests", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  inviteId: uuid("invite_id").notNull().references(() => invites.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  /** Digits with country code, no plus (E.164 without "+"). */
  phone: text("phone").notNull(),
  code: text("code").notNull().unique(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  sentVia: text("sent_via", { enum: ["whatsapp", "text"] }),
  openedAt: timestamp("opened_at", { withTimezone: true }),
  rsvpId: uuid("rsvp_id").references(() => rsvps.id, { onDelete: "set null" }),
  removedAt: timestamp("removed_at", { withTimezone: true }),
});

/** Every founder decision on a package, with what they saw, so Mia can learn the founder's picks. */
export const packageDecisions = pgTable("package_decisions", {
  id: id(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  actor: text("actor").notNull(),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id),
  snapshotVersion: integer("snapshot_version"),
  area: text("area"),
  action: text("action", { enum: ["approve", "assign", "replace", "remove"] }).notNull(),
  fromVendorId: uuid("from_vendor_id").references(() => vendors.id),
  fromPackageId: uuid("from_package_id"),
  toVendorId: uuid("to_vendor_id").references(() => vendors.id),
  toPackageId: uuid("to_package_id"),
  reasons: text("reasons").array().notNull().default([]),
  note: text("note"),
  context: jsonb("context").$type<Record<string, unknown>>().notNull().default({}),
});

/** Flow 10: the family's own decor and cake pictures from the chat. Pros quote on them. */
export const inspirationPhotos = pgTable("inspiration_photos", {
    id: id(),
    createdAt: createdAt(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    area: text("area", { enum: ["decor", "cake"] }).notNull(),
    source: text("source", { enum: ["uploaded", "picked"] }).notNull().default("uploaded"),
    storagePath: text("storage_path").notNull(),
    contentType: text("content_type").notNull(),
    sha256: text("sha256").notNull(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
});

/** Flow 10 part 2: a pro asked to quote on a family's pictures, before the package. */
export const quoteRequests = pgTable("quote_requests", {
  id: id(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  bookingId: uuid("booking_id")
    .notNull()
    .references(() => bookings.id, { onDelete: "cascade" }),
  area: text("area", { enum: ["decor", "cake"] }).notNull(),
  vendorId: uuid("vendor_id")
    .notNull()
    .references(() => vendors.id),
  state: text("state").notNull().default("SENT"),
  version: version(),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  replyBy: timestamp("reply_by", { withTimezone: true }).notNull(),
  remindedAt: timestamp("reminded_at", { withTimezone: true }),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
  freeThatDay: boolean("free_that_day"),
  needsFounderOk: boolean("needs_founder_ok").notNull().default(false),
  founderOkAt: timestamp("founder_ok_at", { withTimezone: true }),
  founderOkBy: text("founder_ok_by"),
  /** Fixed-price ask: per size, the price read from the pro's matched setup (never typed by the pro). */
  offerSizes: jsonb("offer_sizes").$type<OfferSize[]>(),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  releasedAt: timestamp("released_at", { withTimezone: true }),
  /** The founder's note to the pro on this ask (decisions 2026-12-21). */
  founderNote: text("founder_note"),
});

export interface OfferSize {
  key: "backdrop_cents" | "full_cents" | "cake_cents";
  cents: number;
  pkgId: string;
  setup: string;
  /** Who matched the setup: Mia (quote.match) or code's fallback rule when Mia couldn't. */
  by: "mia" | "rule";
  /** Set when the founder changed the price before sending: the price from their list, and why. */
  listCents?: number;
  note?: string;
}

/** One answer per family picture: can they make it, what changes, how close, and the price per size. */
export const quoteItems = pgTable("quote_items", {
  id: id(),
  createdAt: createdAt(),
  quoteRequestId: uuid("quote_request_id")
    .notNull()
    .references(() => quoteRequests.id, { onDelete: "cascade" }),
  inspirationPhotoId: uuid("inspiration_photo_id")
    .notNull()
    .references(() => inspirationPhotos.id),
  answer: text("answer", { enum: ["as_is", "with_changes", "not_this"] }).notNull(),
  changes: text("changes"),
  closeness: text("closeness", { enum: ["same", "close", "different"] }),
  backdropCents: integer("backdrop_cents"),
  fullCents: integer("full_cents"),
  cakeCents: integer("cake_cents"),
  /** Mia's sort of the pro's changes (unsure counts as large), and the changes in plain words for the family. */
  changeSize: text("change_size", { enum: ["small", "large"] }),
  familyWords: text("family_words"),
});
