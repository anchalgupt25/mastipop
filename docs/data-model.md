# Data model

> Status: reconciled with founder decisions on Nov 10, 2026 (venue-first intake, flat commission, 20/50/30 payments, Class A cake, invite-first). **Claude Code to turn into migrations; founder to skim the state diagrams.**

Postgres (Supabase). Money in integer cents. Timestamps `timestamptz` in UTC. Every table has `id uuid`, `created_at` and `updated_at`. Every state-bearing table has `state` and `version int` (optimistic locking).

## Conventions
- **One door:** state changes only through `transition(entity, id, to_state, actor, expected_version, payload)`. It checks the allowed-transition table below, writes the new state and a `transitions` row in one transaction, and rejects a version mismatch.
- **Append-only logs:** `transitions`, `messages`, `approvals`, `model_calls` (and `prevetting_reports`). Never update or delete rows in them. One exception: Remove this pro deletes that pro's `messages` and `prevetting_reports` rows inside its own transaction (`mastipop.erasing_pro`); `transitions` are never deleted.
- **Role views:** `host_view_*` and `vendor_view_*` Postgres views expose only what each side may see (`business-rules.md` §5). Mia's context builders read only these views.
- **RLS:** a host reads only their own rows; a vendor only theirs; guests only through a signed invite slug.

## Tables

### People and accounts
| Table | Key fields |
|---|---|
| `waitlist` | kind (host · vendor), name, email (unique per kind, any capitals), phone? (required for vendors, stored +1…), city, city_other?, party_month?, business_name?, vendor_categories[]?, link?, source (qr · social · direct), utm, consent_marketing, created_at |
| `hosts` | name, email, email_verified_at, phone?, zip, referred_by, second_decision_maker {name, phone}? |
| `vendors` | sample (local and test seed only: made-up demo pros), sheet_id (the rate-card workbook's Vendor ID, unique; set for pros added in /ops), sheet_category, open_to_custom, legal_name, display_name, business_name?, phone, phone_verified_at, email, email_verified_at, contact_email? (step 0e, unconfirmed, not unique; founder-only), home_zip, service_area {miles? cities[]}, years, works_from (home · shop), languages[], age_confirmed_at, whatsapp_opt_in_at, terms_accepted_at, terms_version, onboarding_state, reliability_score, response_speed, zelle_contact? (column `zelle`: phone or email, step 8z), founding_until? (date; founding pro, no commission on parties booked before it), removed_at?, removed_by? (hidden by Remove this pro: has job history, contact details wiped), zelle_qr_path?, baker_permit (cfo_class_a · cfo_class_b · retail_permit · none)?, id_checked_at?, id_checked_by?, partner_rate_note?, contact_name, city, bio, categories[] (chip ids), travel_fee_rule {free_cities?, free_miles?, fee_outside_cents?, note?}, weekends {sat, sun}, whatsapp_opt_in, category_answers {cosmetic_grade?, borax_free?, rents_jumpers?, return_gift?, cake_delivery? {delivers_to_venue, same_city_fee_cents?, bay_area_fee_cents?}, has_jumper_insurance?, rental_details? {delivery included·fee·pickup_only, delivery_fee_cents?, setup included·fee·drop_off, setup_fee_cents?, generator included·fee·none, generator_fee_cents?, hours_included (null = whole day), extra_hour_cents?, setup_timing party_day·day_before_ok, pickup_timing after_party·next_day, other_charges?}}, source_choice, onboarding_flags, waitlisted_at?, submitted_at?, last_active_at, story (their words from step 0; '' = skipped), motivations[] (step 0b), contact_channel (whatsapp · sms; job alerts and messages), job_alerts_ok_at, test_data (local only: hidden from the board by `pnpm db:clean-test-pros`), calendar_feed_hash (flow 11: hash of the private jobs-feed link; null = no link) |
| `vendor_links` | vendor_id, purpose (resume), token_hash (unique; the token is never stored), expires_at, used_at? — single-use links back to a pro's draft, sent in the one reminder to an early email |
| `vendor_sources` | vendor, kind (instagram · facebook · website · ratecard · photos · chat), url_or_file, read_at, extracted_json, owner_checked_at, owner_checked_by (the founder confirmed the page is theirs), status (queued · read · failed · not_needed) |
| `vendor_codes` | channel (sms · email), destination, purpose (signin · verify), vendor?, code_hash? (null when Twilio Verify holds the code), ip, expires_at, attempts, locked_until, consumed_at, invalidated_at |
| `auth_devices` | user_kind, user_id, token_hash, device_fingerprint, last_seen_at, expires_at, revoked_at |
| `deeplink_tokens` | user_id, job_id?, token_hash, expires_at, used_at |

### Supply
| Table | Key fields |
|---|---|
| `vendor_services` | vendor, category (decor · activity · photography · cake · return_gift · rental · makeup · hair), subtype, includes {materials, setup, cleanup}, ages {min,max}, max_kids, duration_min, kids_per_attendant, venue_needs {space, surface, power, indoor_outdoor, kids_seating (pro_brings · venue_provides; step 1t, activities), seating_costs_more?}, mess_level, lead_time_days, travel_fee_rule, open_to_custom {surcharge_cents?, extra_lead_days?}, specialties[] (what they've done for this kind of work: `SPECIALTIES` ids or their own words; null = not asked yet, [] = not sure yet), activity_ages (activities only, step 1d: per activity key in specialties[], {safe_min, best_min, best_max} in whole years, 0 = under 1, 12 = 12+, or null = skipped; best_min ≥ safe_min, best_max ≥ best_min, checked in code), status (draft · confirmed · new_needs_trial), level (premium · standard · budget · trial; founder only, Dec 10), tags[] ("type:word", type style · price · best_for · note; founder only, Dec 10), return_gift {made_to_theme bool, generic bool, min_qty, lead_days, name_tags bool, packed_per_kid bool, delivers_to_venue bool, delivery_zips[], delivery_fee_cents}? |
| `vendor_packages` | service, name, tier?, includes?, price_rule (flat · tiered · per_head · hourly), base_cents, cap_kids?, extra_per_kid_cents?, rate_cents?, min_hours?, public_price_cents?, seating_extra_cents? (activities, step 1t: the extra when the pro brings kids' tables and chairs, integer cents > 0; set only when bringing them costs more), extras?, themeable?, lead_time_days?, look_defining bool, source (chat · ratecard · import · ops), confirmed_at? (the vendor's Confirm tap) |
| `add_ons` | package, label, delta_cents (±), direction (up · down) |
| `market_averages` | service_key, avg_cents, sample_size, updated_at (no longer sets commission; used for the founder's price review and as a fallback for budget options) |
| `portfolio_items` | vendor, service, storage_path, source (upload · import · live_capture), tags {themes[], colours[], elements[]}, quality_score 1–5, reverse_search {status, matches[]}, faces_blurred bool, confirmed_own_work_at, content_type, sha256, studio_address? (makeup and hair pros: where clients come; host sees it only after booking), removed_at? (older rows only: removing a photo now deletes the row and the file), needs_check_at? (added after approval: clients don't see it until the founder checks it) |
| `vendor_calendar` | vendor, day, source (app · google · founder), parts (morning · afternoon · evening; at least one). One row per vendor, day and source; no row = free. Google rows are replaced on each read (flow 11) |
| `vendor_calendar_links` | vendor (one link each), provider (google), refresh token **encrypted** (AES-256-GCM, `CALENDAR_TOKEN_KEY`), connected at, last read at, last error. Scope `calendar.freebusy` only; no event details are ever stored |
| `vendor_review_notes` | vendor, author (founder · pro), author_email?, kind (question · reply · approved · declined · message · photos · change · change_decided), body, document?, sent_via[] (whatsapp · sms · email) — the review thread on the New pros board |
| `vendor_profile_edits` | vendor, kind (field · specialties · activity_ages · kids_seating · package · package_remove · links), target (field name, area chip, activity, package id or `new:<uuid>`, or empty), proposed jsonb (checked), previous jsonb (live value when asked), state (PENDING · APPROVED · DECLINED · WITHDRAWN), version, decided_at?, decided_by?, note? (the founder's words when not approved). One PENDING row per (vendor, kind, target). An approved pro's change waits here; clients see the live profile until Approve (flow 05 "My profile") |
| `vendor_documents` | vendor, kind (cfo_class_a · cfo_class_b · retail_permit · insurance · other), file, valid_until, verified_by? |
| `prevetting_reports` | vendor, checks[] {name, result pass·flag·fail, evidence}, overall (pass · review · not_yet), created_at |
| `venues` | name, type, area, zip, source (curated · web), source_url?, found_at?, indoor_outdoor, capacity, price_range, good_for_time_of_day[], outside_vendor_policy, booking_link?, booking_steps? (shown when publicly known), phone? (shown when steps aren't public), lead_time_days, notes |

### Party
| Table | Key fields |
|---|---|
| `bookings` | host, zip, occasion, child {names[], age_turning?, due_month?, gender? (boy · girl · null), loves[]}, ideas {text, source (host · mia)}, date, time_of_day (morning · afternoon · evening), time_window?, flexible_range?, venue_status (booked · tentative · pending), venue {address, indoor_outdoor, rules, setup_access, power, parking}, venue_id? (tentative or booked pick from `venues`), venue_prefs {indoor_outdoor, venue_budget_cents}?, adults, kids, kids_ages[], budget_cents?, budget_firm bool, top_priority? (price · quality · likeness · wow) and second_priority? (Dec 13), host_phone? and sms_opt_in (Dec 13), budget_option_shown?, theme, theme_source (host · suggested), colours[], what_kids_remember, cultural_notes, allergens[], caterer_time?, state, version, promised_at?, prices_valid_until?, booking_window_ends_at?, commission_pct_snapshot, fee_cents_snapshot, session_id, source (waitlist_invite · qr · social · referral · direct), utm?, device, followed_up_at?, review_started_at, review_due_at (the parent's promise), package_approved_at, package_approved_by (founder review, Dec 10). Principal model (2026-12-14, flow 10 step 6h): brief.estimates {decor?, cake?: {estimate_cents, middle_cents, answer ok · high, agreed_cents}}; package lines also store cost_cents (the pro's quote) next to host_line_cents, and margin is host_line_cents − vendor_offer_cents (founder-only); asks_ready_at?, asks_auto_send_at?, asks_sent_at?, asks_sent_by? ("founder:<email>" or "auto"): job asks waiting for the founder (decisions 2026-12-21); test_run bool (planned through a private tester link, decisions 2026-12-22: labelled for the family, pros and ops, cancellable by the founder at any stage, left out of reports) |
| `category_prefs` | booking, category, mode (included · fixed · skipped · host_handles; "Already sorted" = host_handles), design_fidelity? (exact · close · open, Dec 13), existing_quote {cents?, includes?, screenshot_path?}? (Dec 13, never shown to pros), wish (must_have · nice_to_have · dont_want · dont_care), rating 1–5?, fixed_cents?, budget_firm bool, items_wanted[], items_not_wanted[], gift_style? (theme · generic · host_buys), per_gift_budget_cents? |
| `inspiration_photos` | booking, category (decor · cake · …, Dec 13), source (picked · uploaded), portfolio_item?, storage_path, tags, host_note? |
| `package_snapshots` | booking, version (unique per booking; a stale write fails), lines[] {area, vendor, package, name, includes, why[], travel_fee_cents, quote_cents, host_line_cents, vendor_offer_cents, paid_direct, must_have, sample}, alternatives {area: options[]} (other eligible choices the host can swap in), left_out[] {area, reason: budget · no_pro · host_buys · host_brings, add_back_cents?}, total_cents, collected_by_mastipop_cents, paid_direct_cents, fee_cents, budget_cents, budget_firm, created_at. Server only: the host view never carries vendor_offer_cents or a pro's name. Flow 10: a line may carry quote {request, photo, answer, closeness, changes}, sizes[] {key, label, quote/host/vendor cents, our_pick} and size (null until the family picks); add_ons[] holds extras offered switched off (photography), a switched-on one is also in lines |
| `jobs` | booking, category, vendor (slice 8), vendor_package, name, host_line_cents, vendor_offer_cents, paid_direct, confirmed_at; add_ons[], brief_snapshot {theme, colours, notes, guests, ages}, photo_ids[], arrival_window, ready_by, host_line_cents, vendor_offer_cents, state, version |
| `vendor_requests` | job, vendor, rank, template, sent_at, reply_by, last_call_at?, state, version |
| `holds` | vendor, date, window, job, expires_at, released_at? |
| `photo_checks` | job, inspiration_photo, vendor, state, vendor_answer (as_is · with_changes · not_this), vendor_comments {chips[], text}, illustration_path?, alternative_portfolio_item?, host_response?, agreed_points[], version |
| `change_requests` | booking, job?, requested_by, text, state (open · vendor_asked · approved · declined), price_delta_cents? |
| `invites` | booking (one each), slug (128-bit, rotatable), headline, message, from_line, colour (pink · marigold · mint · sky), theme_snapshot, start_time, end_time?, rsvp_by (≤ T−7), design_approved_at?, created_before_booking bool, version. (emailed_to[] comes with "Email it for me", not in the alpha) |
| `invite_guests` | invite, name, phone (digits with country code, no plus), code (16 URL-safe characters, in the personal link), sent_at, sent_via (whatsapp · text), opened_at, rsvp (the reply sent from this link), removed_at. One live row per number per invite. Server only (no browser policy). Decisions 2026-12-15. |
| `rsvps` | invite, guest_name, response (yes · maybe · no), adults, kids (0–20 each), allergies (allergies or diet), note (for the family), source (link · host_entered), edit_token_hash (the guest's browser keeps the token), removed_at. (phone, reminder_opt_in and marketing_opt_in come with texting) |
| `quote_requests` | (Dec 13, flow 10; built Dec 14) booking, area (decor · cake), vendor, state (DRAFT · SENT · ANSWERED · CONFIRMED · RELEASED · DECLINED · EXPIRED · CANCELLED), sent_at, reply_by, reminded_at?, answered_at?, free_that_day?, needs_founder_ok bool, founder_ok_at?, founder_ok_by?, **offer_sizes** jsonb (fixed-price ask, 2026-12-20: per size the price, the pro's matched setup and whether Mia or code's rule matched it; never typed by the pro), confirmed_at?, released_at?, founder_note? (≤ 500, the founder's note to the pro, decisions 2026-12-21; shown on the ask in the app and the email), version. Each **offer_sizes** entry may carry `listCents` and `note` when the founder changed the price before sending. One per booking, area and pro. **DRAFT** (decisions 2026-12-21): Mia's planned ask, waiting for the founder; never shown to the pro; DRAFT→SENT by the founder's Send or the system after `quotes.founder_auto_send_hours`; DRAFT→CANCELLED when the founder removes the pro (or the party left review first). Moves: SENT→ANSWERED and SENT→DECLINED by the pro's tap; ANSWERED→CONFIRMED ("Yes, it all works") by the pro's tap; ANSWERED→DECLINED by the pro ("No, it doesn't work") or the system (only large changes or "No"); SENT/ANSWERED→EXPIRED by the timer or founder; CONFIRMED→RELEASED by the 48-hour timer (`quotes.pro_hold_hours`) or founder; SENT/ANSWERED/CONFIRMED→CANCELLED by system or founder; all through `transition()`. Only CONFIRMED answers go in the package |
| `quote_items` | One per picture: quote_request, inspiration_photo, answer (as_is · with_changes · not_this), changes? (text), closeness? (same · close · different), backdrop_cents?, full_cents? (backdrop + welcome board + small arch), cake_cents? (copied from offer_sizes), change_size? (small · large; Mia's sort, unsure = large), family_words? (Mia's plain sentence for the family; the only change wording the family sees). Written in the same transaction as SENT→ANSWERED |
| `proof_photos` | job, storage_path, kind (setup · arrival), received_at |

### Money (alpha: recorded by hand)
| Table | Key fields |
|---|---|
| `payments` | booking, job? (set for direct payments), kind (deposit · pre_party · party_day · direct · refund; slice 8 has no hold payment in the alpha), payee (mastipop · vendor_direct), amount_cents, due_at, method (zelle_manual · stripe), reference, status (due · received · refunded · failed), recorded_by, host_confirmed_at?, vendor_confirmed_at? (direct payments) |
| `payouts` | job, vendor, kind (first_20 · final_80), amount_cents, due_at, release_conditions_met_at?, method (zelle_manual), status (waiting · due · paid · not_owed), paid_at, reference, override_reason? |

### Logs and ops
| Table | Key fields |
|---|---|
| `package_decisions` | at, actor (founder), booking, snapshot_version, area?, action (approve · assign · replace · remove), from_vendor?, from_package?, to_vendor?, to_package?, reasons[] (tapped chips), note?, context {state, brief summary, before, after, candidates[] with eligible and blockers}. Server only; training data for Mia's picks (decisions 2026-12-10) |
| `transitions` | entity, entity_id, from, to, actor (system · host · vendor · founder · mia · guest), reason, forced (founder override), payload, at |
| `messages` | thread (host:{id} · vendor:{id} · guest:{id}), direction, channel (web · whatsapp · sms · email), template?, body, buttons[], media[], intent?, confidence?, at |
| `approvals` | gate (vendor · package · price_change · free_text · photo_check · follow_up), entity_id, decision, by, note, at |
| `model_calls` | role, task, model, input_hash, latency_ms, tokens_in, tokens_out, cost_cents, passed_validation, at |
| `ops_flags` | kind (quote_above_public · price_too_low_twice · unclassified_text · photo_check_stuck · late_vendor · direct_payment_unconfirmed · host_payment_late …), entity_id, status |
| `funnel_events` | session_id (one per intake, also used for same-device resume), booking?, host?, event (from each flow's Events list), step?, screen?, props (allow-listed keys only), source (server · client), device (phone · desktop), at. Client rows are skipped under DNT/GPC. Anonymous rows deleted after 90 days unless the session gets an email |
| `scheduled_jobs` | kind, entity, entity_id, run_at, payload, state (pending · running · done · cancelled · failed), attempts, max_attempts, last_error, locked_at, done_at; claimed with `FOR UPDATE SKIP LOCKED`; run every minute by `pg_cron` |
| `model_config` | role_task (e.g. `host.chat`), provider, model_id, effort, fallback, rollout_pct |

## State machines

Allowed transitions are listed explicitly. Anything not listed is rejected. Each row is a test case.

### Vendor onboarding (`vendors.onboarding_state`)
```mermaid
stateDiagram-v2
  [*] --> STARTED
  STARTED --> PROFILE_DRAFT: first answer saved
  PROFILE_DRAFT --> TERMS_ACCEPTED: P0 complete + tap I agree (transition() reads P0 from the rows)
  TERMS_ACCEPTED --> PRE_VETTED: Mia report (pass/review/not_yet)
  PRE_VETTED --> IN_REVIEW: pass or review
  PRE_VETTED --> PROFILE_DRAFT: not_yet (missing items)
  IN_REVIEW --> APPROVED: founder
  IN_REVIEW --> NEEDS_INFO: founder
  IN_REVIEW --> DECLINED: founder
  NEEDS_INFO --> IN_REVIEW: vendor adds info
  APPROVED --> ACTIVE: first job accepted
```

### Booking (`bookings.state`)
`venue_status` (booked · tentative · pending) is a field, not a state: intake carries on with a tentative venue.
```mermaid
stateDiagram-v2
  [*] --> INTAKE
  INTAKE --> PACKAGE_SHOWN: host confirms summary (founder review off)
  INTAKE --> PACKAGE_REVIEW: Mia's first pick waits for the founder (review on)
  PACKAGE_REVIEW --> PACKAGE_SHOWN: founder approves it for the parent
  PACKAGE_SHOWN --> HELD: Hold my date (venue may be tentative)
  HELD --> APPROVED: founder approves package
  APPROVED --> SOURCING: vendor asks sent
  SOURCING --> CONFIRMED: every job HELD and photo checks agreed
  SOURCING --> NEEDS_ATTENTION: category exhausted or promise at risk
  NEEDS_ATTENTION --> SOURCING: founder action
  CONFIRMED --> BOOKED: host books (venue_status = booked; deposit recorded)
  CONFIRMED --> EXPIRED: 48 h, no booking
  PACKAGE_SHOWN --> EXPIRED: prices stale (refresh on open)
  BOOKED --> DETAILS_LOCKED: T−7
  DETAILS_LOCKED --> PARTY_DAY: date
  PARTY_DAY --> COMPLETED: all jobs DONE
  COMPLETED --> CLOSED: payouts paid + feedback
  BOOKED --> CANCELLED: host or founder
  DETAILS_LOCKED --> CANCELLED: host or founder
  PARTY_DAY --> CANCELLED: host or founder (no refund)
  INTAKE --> CANCELLED: founder, test run only
  PACKAGE_REVIEW --> CANCELLED: founder, test run only
  PACKAGE_SHOWN --> CANCELLED: founder, test run only
  HELD --> CANCELLED: founder, test run only
  APPROVED --> CANCELLED: founder, test run only
  SOURCING --> CANCELLED: founder, test run only
  NEEDS_ATTENTION --> CANCELLED: founder, test run only
  CONFIRMED --> CANCELLED: founder, test run only
  EXPIRED --> CANCELLED: founder, test run only
```
Guards: CONFIRMED → BOOKED is rejected unless `venue_status = booked`. The founder's cancel before BOOKED is rejected unless `test_run` (decisions 2026-12-22). Cancellation writes the refund due per `business-rules.md` §2.

### Vendor request (`vendor_requests.state`)
```mermaid
stateDiagram-v2
  [*] --> ASKED
  ASKED --> HELD: Accept (photo check clear)
  ASKED --> PHOTO_CHECK: vendor answers with changes / not this
  PHOTO_CHECK --> ASKED: host agrees → Accept unlocked
  PHOTO_CHECK --> RELEASED: host declines all options
  ASKED --> DECLINED: Not available
  ASKED --> PRICE_LOW: Price too low
  PRICE_LOW --> HELD: I'll accept at $X, job still open, before last call
  PRICE_LOW --> CLOSED: last call passed or job filled
  ASKED --> NO_REPLY: reply window ends
  HELD --> BOOKED: host books
  HELD --> RELEASED: booking expired or other vendor chosen
  BOOKED --> ARRIVED
  ARRIVED --> DONE: setup photo received
```
Rule: while a request is in PHOTO_CHECK, the orchestrator doesn't ask the next vendor; the vendor's slot is held.

### Photo check (`photo_checks.state`)
```mermaid
stateDiagram-v2
  [*] --> AWAITING_VENDOR
  AWAITING_VENDOR --> CLEAR: as is
  AWAITING_VENDOR --> AWAITING_HOST: with changes / not this (comments required)
  AWAITING_HOST --> AGREED: host OKs edited version or the vendor's own photo
  AWAITING_HOST --> AWAITING_VENDOR: host proposes something new
  AWAITING_HOST --> FAILED: host declines all; founder notified
```
Picked photos tagged to the same vendor start as CLEAR.

### Job (`jobs.state`)
OPEN → SOURCING → HELD → BOOKED → ARRIVED → DONE → PAID, plus CANCELLED from any state before DONE (founder only).

## Seed data (for tests and local dev)
- 10 vendors across decor, slime, face painting, balloons, magician, photography, cake, return gifts, rentals, with rate cards using every price rule. Include one quote above its public price (blocked) and one vendor with no online presence.
- 30 portfolio items with tags; 3 marked as found elsewhere online (for vetting tests).
- 5 venues (park, community room, party hall, play space, clubhouse).
- 3 bookings: a 1st birthday (decor and cake lead, parents' ideas, tentative venue), a 5th birthday jungle theme (activity lead, one uploaded photo, must-have magician, firm budget), and a baby shower.
- Bakers: one CFO Class A (paid direct), one Class B, one with a retail permit.
- Fake phone numbers in the +1 555 range only.
