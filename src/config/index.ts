// The single source of business numbers. Code reads `config`; tests can use
// `withOverrides` (e.g. to switch the planning fee on) without touching the file.
import { z } from "zod";
import raw from "../../config/business-rules.json";

const hhmm = z.string().regex(/^\d{2}:\d{2}$/, "expected HH:MM");
const pct = z.number().min(0).max(100);
const cents = z.number().int().nonnegative();

const schema = z.object({
  timezone: z.string(),
  commission: z.object({
    vendor_pct: pct,
    block_quote_above_public_price: z.boolean(),
    class_a_cake_pct: pct,
  }),
  founding_pros: z.object({
    enabled: z.boolean(),
    limit: z.number().int().nonnegative(),
    months: z.number().int().positive(),
    commission_pct: pct,
  }),
  planning_fee: z.object({
    enabled: z.boolean(),
    bands: z
      .array(z.object({ min_total_cents: cents, max_total_cents: cents.nullable(), fee_cents: cents }))
      .min(1),
  }),
  category_weights_by_rating: z.record(z.enum(["1", "2", "3", "4", "5"]), z.number().nonnegative()),
  addons_per_category: z.object({ upgrades: z.number().int(), downgrades: z.number().int() }),
  budget_options: z.object({
    count_min: z.number().int(),
    count_max: z.number().int(),
    use_past_parties_after_completed: z.number().int(),
    return_gift_ranges_count: z.number().int(),
  }),
  package: z.object({ default_hours: z.number().positive(), other_options_per_line: z.number().int().min(0), example_party_kids: z.number().int().positive() }),
  package_review: z.object({
    enabled: z.boolean(),
    host_promise_hours: z.number().positive(),
    first_reminder_hours: z.number().positive(),
    reminder_every_hours: z.number().positive(),
    quiet_from: hhmm,
    quiet_until: hhmm,
  }),
  return_gifts: z.object({ alternatives_shown: z.object({ cheaper: z.number().int(), more_special: z.number().int() }) }),
  cake: z.object({
    through_mastipop_permits: z.array(z.string()),
    direct_payment_permits: z.array(z.string()),
    /** Pro sign-up (step 8b, cake delivery): the delivery fees MastiPop suggests to bakers. */
    delivery_recommended_same_city_cents: cents,
    delivery_recommended_bay_area_cents: cents,
  }),
  host_payments: z.object({
    hold_amount_cents_launch: cents,
    hold_is_payment_in_alpha: z.boolean(),
    method_alpha: z.string(),
    zelle_to: z.string(),
    memo_prefix: z.string(),
    schedule: z
      .tuple([
        z.object({ kind: z.literal("deposit"), pct, due: z.literal("at_booking") }),
        z.object({ kind: z.literal("pre_party"), pct, due_days_before: z.number().int(), reminder_days_before: z.number().int() }),
        z.object({
          kind: z.literal("party_day"),
          pct: z.literal("remainder", { error: "the last instalment must be the remainder" }),
          due_days_before: z.literal(0),
          due_local_time_default: hhmm,
          reminder: z.string(),
          reminder_local_time: hhmm,
        }),
      ]),
  }),
  cancellation: z.object({
    full_refund_within_hours_of_booking: z.number().nonnegative(),
    deposit_kept_after: z.boolean(),
    no_further_charge_before_pre_party_payment: z.boolean(),
    refund_pct_of_pre_party_payment_default: pct,
    party_day_refund_pct: pct,
    party_day_payment_still_owed: z.boolean(),
    vendors_keep_paid_payouts: z.boolean(),
  }),
  // Percent of the pro's own price (decisions.md 2026-12-14): 20% within 24 h of booking, 60% on party day.
  vendor_payouts: z.object({
    first_pct_of_price: pct,
    first_due_hours_after_booked: z.number(),
    final_pct_of_price: pct,
    final_requires: z.array(z.string()),
    method_alpha: z.string(),
  }),
  timers: z.object({
    min_notice_days: z.number().int(),
    price_validity_days: z.number().int(),
    promise_hours_after_hold: z.number(),
    promise_alert_minutes_before: z.number(),
    daytime_start: hhmm,
    daytime_end: hhmm,
    vendor_reply_window_daytime_minutes: z.number().positive(),
    vendor_reminder_at_fraction: z.number().gt(0).lt(1),
    max_vendors_per_category: z.number().int(),
    price_too_low_last_call_local_time: hhmm,
    price_too_low_alert_count: z.number().int(),
    hold_after_all_confirmed_hours: z.number(),
    hold_host_reminder_hours: z.number(),
    photo_check_host_reminder_daytime_minutes: z.number(),
    photo_check_founder_alert_hours: z.number(),
    change_cutoff_days_before: z.number().int(),
    details_check_days_before: z.number().int(),
    details_check_local_time: hhmm,
    reconfirm_local_time: hhmm,
    reconfirm_reminder_local_time: hhmm,
    reconfirm_call_by_local_time: hhmm,
    reconfirm_backup_by_local_time: hhmm,
    arrival_grace_minutes: z.number(),
    feedback_days_after: z.number().int(),
    venue_nudge_hours: z.number(),
    venue_nudge_repeat_days: z.number(),
    saved_package_checkin_hours: z.number(),
  }),
  auth: z.object({
    otp_digits: z.number().int(),
    otp_ttl_minutes: z.number(),
    otp_max_attempts: z.number().int(),
    otp_lockout_minutes: z.number(),
    otp_max_sends_per_hour: z.number().int(),
    otp_max_sends_per_hour_per_ip: z.number().int().positive(),
    otp_resend_cooldown_seconds: z.number().int().nonnegative(),
    vendor_signin_by_text: z.boolean(),
    vendor_session_days: z.number(),
    host_session_days: z.number(),
    host_invite_link_ttl_days: z.number(),
    ops_session_hours: z.number().positive(),
    deeplink_token_ttl_hours: z.number(),
    reverify_after_inactive_days: z.number(),
  }),
  vendor_p0: z.object({
    min_work_photos_alpha: z.number().int(),
    min_age: z.number().int(),
    requires: z.array(z.string()),
    requires_for_bakers: z.array(z.string()),
  }),
  prevetting: z.object({ min_quality_avg: z.number(), min_photos_per_service: z.number().int(), launch_area: z.string() }),
  vendor_onboarding: z.object({
    terms_version: z.string().min(1),
    phone_code_at_signup: z.boolean(),
    reminder_after_hours: z.number().positive(),
    max_reminders: z.number().int().nonnegative(),
    resume_link_ttl_days: z.number().positive(),
    photo_max_bytes: z.number().int().positive(),
    photos_min_distinct_setups: z.number().int().positive(),
    read_rate_card_areas: z.array(z.string()),
    max_packages: z.number().int().positive(),
    max_packages_with_rentals: z.number().int().positive(),
    launch_area_zip_prefixes: z.array(z.string().regex(/^\d{3,5}$/)).min(1),
    service_area_cities: z.array(z.string()).min(1),
  }),
  privacy: z.object({ anonymous_intake_retention_days: z.number().int().positive() }),
  invites: z.object({
    rsvp_by_latest_days_before: z.number().int().positive(),
    rsvp_by_default_days_before: z.number().int().positive(),
    max_people_per_reply: z.number().int().positive(),
    max_replies_per_invite: z.number().int().positive(),
  }),
  pro_calendar: z.object({
    day_parts: z.object({
      morning: z.tuple([z.string().regex(/^\d{2}:\d{2}$/), z.string().regex(/^\d{2}:\d{2}$/)]),
      afternoon: z.tuple([z.string().regex(/^\d{2}:\d{2}$/), z.string().regex(/^\d{2}:\d{2}$/)]),
      evening: z.tuple([z.string().regex(/^\d{2}:\d{2}$/), z.string().regex(/^\d{2}:\d{2}$/)]),
    }),
    min_busy_minutes: z.number().int().positive(),
    horizon_days: z.number().int().positive().max(366),
    sync_every_hours: z.number().int().positive(),
    months_shown: z.number().int().positive().max(12),
  }),
  pricing: z.object({
    model: z.literal("principal"),
    margin_enabled: z.boolean(),
    estimate_round_cents: z.number().int().positive(),
    target_margin_pct: pct,
    margin_floor_pct: pct,
  }),
  quotes: z.object({
    enabled: z.boolean(),
    max_pros_per_category: z.number().int().positive(),
    min_pros_per_category: z.number().int().positive(),
    pro_hold_hours: z.number().int().positive(),
    reply_daytime_minutes: z.number().int().positive(),
    reminder_daytime_minutes: z.number().int().positive(),
    expire_daytime_minutes: z.number().int().positive(),
    min_answers: z.number().int().positive(),
    max_price_cents: z.number().int().positive(),
    founder_approves_asks: z.boolean(),
    founder_auto_send_hours: z.number().positive(),
    founder_first_reminder_hours: z.number().positive(),
    founder_reminder_every_hours: z.number().positive(),
  }),
  rounding: z.object({
    internal: z.literal("half_up_cent"),
    host_line: z.literal("ceil_dollar"),
    payment_schedule_last_instalment: z.literal("remainder"),
  }),
}).superRefine((c, ctx) => {
  // The two payouts are all the pro receives: together they equal the price minus MastiPop's commission.
  const paid = c.vendor_payouts.first_pct_of_price + c.vendor_payouts.final_pct_of_price;
  if (paid !== 100 - c.commission.vendor_pct) {
    ctx.addIssue({
      code: "custom",
      path: ["vendor_payouts", "final_pct_of_price"],
      message: `first_pct_of_price + final_pct_of_price must equal 100 - commission.vendor_pct (${100 - c.commission.vendor_pct}), got ${paid}`,
    });
  }
});

export type Config = z.infer<typeof schema>;

export function parseConfig(input: unknown): Config {
  const result = schema.safeParse(input);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    throw new Error(`config/business-rules.json is invalid:\n- ${problems.join("\n- ")}`);
  }
  return result.data;
}

export const config: Config = Object.freeze(parseConfig(raw)) as Config;

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

function merge<T>(base: T, patch: DeepPartial<T> | undefined): T {
  if (patch === undefined) return base;
  if (Array.isArray(base) || typeof base !== "object" || base === null) return patch as T;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    out[k] = merge((base as Record<string, unknown>)[k], v as never);
  }
  return out as T;
}

/** A validated copy of the config with some values changed. For tests and what-ifs only. */
export function withOverrides(patch: DeepPartial<Config>): Config {
  return parseConfig(merge(structuredClone(raw) as unknown as Config, patch));
}
