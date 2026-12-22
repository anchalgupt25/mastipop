# Business rules

> Status: reconciled with the founder's answers on Nov 10, 2026 (see `decisions.md`). Anything still undecided is in `open-questions.md` and marked ⚠️ here.

Every number here is mirrored in `config/business-rules.json`. Code reads the config; tests use the worked examples below as table-driven cases. All money is integer cents; internal maths rounds half-up to the cent, and host-facing line prices round up to the whole dollar. All times are America/Los_Angeles.

## 1. Pricing

### 1.0 How MastiPop sells (principal model, decided 2026-12-14)
- **MastiPop is the seller.** The family buys one party package from MastiPop at a price MastiPop sets. MastiPop books each pro as its own subcontractor, at the pro's quote minus MastiPop's commission (§1.1). The family's contract, payment, refunds and support are with MastiPop.
- **The family's price is MastiPop's price, not the pro's.** Code sets each line's price (§1.4 rules 16–18); it may be above what the pro quoted. The difference, plus the commission, is MastiPop's margin. Mia never invents or changes a price (hard rule 2).
- **Honest wording, both sides.** Families are never told they pay what pros charge, or that there are no MastiPop fees or no markup. Pros are told plainly, in their terms and on each offer, that MastiPop sets the price to the family and that they receive their own quote minus the commission. Neither side is told the other side's number (§5).
- **No surprises.** A line's price never goes above the estimate the family said was OK for it (intake step 6h), and the package price is all-in: no fee is added at checkout.
- **Switch:** `pricing.model` in config (`principal`). Margin above the pro's quote is only charged once the host-facing copy no longer carries the old promise (decisions 2026-12-14).

### 1.1 Commission (flat)
- MastiPop takes a **flat 10% commission from the vendor's price**. There is no tier. (A move to 20% was decided and reversed the same day, 2026-12-14: at 20% pros would raise their prices and fewer would sign up while MastiPop is starting.)
- ~~Host's line price = the vendor's quote.~~ Superseded 2026-12-14 by the principal model (§1.0): the host's line price is set by §1.4 rules 16–18. **Vendor is offered = quote − 10%**, whatever the family pays.
- **Founding pros (alpha offer, `founding_pros` in config):** the first **10** pros the founder approves pay **0%** on parties booked in their first **12 months** (until `vendors.founding_until`, a local date set at approval). The host's line is unchanged; the pro is offered the whole quote. In return we ask for honest feedback on sign-up and on their first jobs. Turning the offer off stops new founding pros; those who have it keep it. **Closed 2026-12-07:** every pro approved from then on pays the normal commission (10%); pros already approved as founding pros keep 0% until their date.
- ~~The promise to hosts: "You pay what pros charge. No MastiPop fees for you."~~ **Retired 2026-12-14** (principal model). It must be removed from the waitlist, the package screen, emails and Mia's words before any margin is charged. Replacement wording, used only where price comes up: **"One price for your whole party. Every pro is vetted by MastiPop, and nothing is added at checkout."**
- **Quote guard (keeps our costs honest):** a vendor's MastiPop quote may not be above their recorded public price. If it is, the package is not used in any package until the vendor confirms or lowers the quote, or the founder overrides with a reason (`ops_flag: quote_above_public`).
- Vendors see the commission in their agreement and in each offer, and are told MastiPop sets the price to the family. They never see what the family pays. Hosts never see a pro's name, details, rate, quote or the commission (§5).
- Add-ons follow the same rule.
- Exception: **cake from a Class A baker** carries no commission (paid directly to the baker, §1.6).

### 1.2 Host planning fee
- **Off, and not shown** (`planning_fee.enabled: false` in config). Under the principal model the package price is all-in, so there is no separate "MastiPop fee" line (the "$0" line is removed with the old promise).
- The launch fee bands stay in config, unused until switched on:

| Package total | Fee |
|---|---|
| under $500 | $50 |
| $500 – $999.99 | $75 |
| $1,000 and up | $100 |

When the fee is on, it is recalculated whenever add-ons change the total.

### 1.3 Price rules on a vendor package
| Rule | Example | Formula |
|---|---|---|
| Flat | Lego workshop $350 up to 15 kids | price (cap enforced as eligibility) |
| Tiered | $525 up to 15 kids, +$15 per extra kid | base + max(0, kids − cap) × extra |
| Per head | Return gifts $6 per kid | kids × rate |
| Hourly | Magician $120/h, 1.5 h minimum | rate × max(hours, minimum) |

### 1.4 Building the one package
1. Vendor-price budget = host budget − planning fee for that size (the fee is $0 while it's off; when on, iterate once if the fee band changes).
2. **Must-haves first.** Every category or item the host marked *must have* is placed first, with its cheapest eligible package as a minimum. *Don't want* categories and items are never included. If must-haves alone break a **firm** budget, Mia says so plainly and shows what fits; nothing is silently dropped.
3. Each other **included** category gets its cheapest eligible package as a minimum, then a share of the remainder by weight. Rating → weight: 1→0, 2→1, 3→2, 4→4, 5→7. A rating of 1 means "minimum only". A category budget the host marked **firm** is never exceeded; a **flexible** one may take up to its weight share.
4. If minimums don't fit, drop the lowest-rated non-must-have category and tell the host what adding it back costs.
5. **Choosing the pro per category** (decided Dec 10). Among eligible packages, in this order:
   1. **Fit with the host's own asks**: must-haves, activity ranking, cake and gift style, eggless (as built).
   2. **Within the category's target**: only packages at or under it; if none is, the cheapest (so a level never pushes a line over budget).
   3. **Style fit**: more of the pro's founder tags of type *style* or *best for* (e.g. pastel, balloon-heavy, Indian traditional, baby shower, 1st birthday) found in the brief's theme, ideas, occasion and age wins. Mia does not rank photos in the alpha.
   4. **Level**: the founder's level for that pro in that category: **Premium › Standard › Budget › Trial** (not set counts as Standard). Price-tier and working-note tags never affect the pick.
   5. **Fullest package**: the highest price among those left.
   6. **Rotation**: if still tied, the pro given a job least recently goes first (never given one goes before all others).
   The other eligible packages are shown as "other choices" (`other_options_per_line`).
6. Every line carries a **reason taken from the brief** ("From the photo you picked", "Eggless, as you asked", "You said the magician is a must").
7. Add-ons: up to 2 upgrades and 1 downgrade per category, from the chosen vendor only.
8. **Eligible** = the vendor serves the venue zip (or the tentative venue's zip), kids' ages and count fit, the venue meets the package's needs (power, space, surface, indoor/outdoor), the vendor is free that date and time of day (not already asked, held or booked by MastiPop for another party that date at an overlapping time of day, or any time when either party has no time of day set; nor busy then in their own calendar: a part of the day they marked busy or Google Calendar shows busy for at least `min_busy_minutes`, and a party with no time of day yet is blocked only by an all-day busy day; flow 11), lead time ≥ days until the party, and the quote guard (§1.1) is clear.
9. Default template by age: baby shower or 1st birthday → decor + cake lead. Age 3+ → an activity leads; decor is a simple add of about $200. The host's own ideas override the template.
10. **Return gifts:** style is theme-based, generic, or "I'll buy them" (removes the cost, shows shopping links). Theme-based and generic gifts are made, packed per kid and delivered to the venue on party day by a **return-gift vendor**; MastiPop's team never buys or packs gifts. Priced per head at the host's chosen per-gift range; the package shows the chosen gift plus one cheaper and one more special option from eligible vendors. Eligible also means kids count ≥ the vendor's minimum order, days until the party ≥ their lead time, and they deliver to the venue's ZIP. Delivery fee, if any, is part of the line.
11. **Cake:** in the package like any other line, at the baker's price plus delivery. At sign-up bakers are asked if they deliver to the party venue (MastiPop prefers it) and, if so, their fee in their own city and to other Bay Area cities; MastiPop recommends **$10** and **$20** (`cake.delivery_recommended_same_city_cents`, `cake.delivery_recommended_bay_area_cents`). The baker sets the fee; the recommendation is only a suggestion. Bakers with **CFO Class B or a retail/commercial permit** are paid through MastiPop with the normal commission. **CFO Class A** bakers are paid directly by the host (§1.6), no commission. Bakers with no permit are not eligible.
12. **No eligible pro for an asked-for category** (decided Dec 10): the line stays in the package as "We're finding you a [category]" with no price and no amount in the total, and the founder gets an alert in `/ops` to source one by hand. Hold my date is allowed; the founder can't confirm the booking until that line has a pro and a price, and the host must OK the added price (flow 03). Categories left out for budget (rule 4) or because the host is handling them are unchanged.
13. **Founder review first** (decided Dec 10, `config.package_review`, on during the alpha). The package built by rules 1–11 is Mia's first pick; the parent sees it only after the founder approves it in `/ops`. The parent is promised it within `host_promise_hours` (48). The founder is alerted at once (email; a text once texting is set up), then reminded at `first_reminder_hours` (8) and every `reminder_every_hours` (4) until approved, never between `quiet_from` and `quiet_until` (23:30–08:00 Pacific). The founder may assign, replace or remove any priced option per category (soft checks such as busy or distance may be overridden; the quote guard and baker permit rule never). After the hold, a swap may only cost the parent the same or less. Every founder decision is logged with what they saw (`package_decisions`), so Mia can later learn the founder's picks. Turn `enabled` off when Mia picks alone.
14. **Quotes first for photo-based categories** (Dec 13, flow 10, `config.quotes`). **Fixed-price ask (founder, 2026-12-20; replaces the pro-typed price below):** pros are no longer asked for a price. Mia matches the family's picture to the closest setup on each pro's sign-up price list, per size, and code reads that setup's price (`quote_requests.offer_sizes`). The pro is asked "New job for $X on <day> at <time>. Are you available?", then whether they can recreate the picture (as it is · similar with changes · no). Changes are sorted by Mia into **small** (considered) or **large** (left out, never shown to the family). With as-is or small changes, the pro confirms by tap that the design, date, time and price work, and is told MastiPop will confirm within `quotes.pro_hold_hours` (48); if the family hasn't booked with them by then they're released. At least `quotes.min_pros_per_category` (3) pros are asked when that many are eligible; fewer and the founder is told. Pick order: as it is › small changes, then the family's top priority (rule 18). Earlier text, kept for history: When the host adds pictures for decor or cake, up to `pros_per_category` (3) eligible pros quote on them before the package is built: can do (as is · with changes · not this), what changes, how close (95%+ · close · different), price per size, free that day. Reply within `reply_hours` (12 daytime hours), reminder at half. Code picks by the host's top priority (best price · top quality · looking like my pictures · a wow moment), never a "different look" when the host asked for exact, never over a firm budget. A quote above the pro's nearest public price needs founder approval. Decor is quoted and shown in two sizes: backdrop only, and backdrop + welcome board + small arch. The host's budget and existing quotes are never shown to pros.
   **Founder approves the asks (founder, 2026-12-21; `quotes.founder_approves_asks`, on for the pilot).** Mia plans who to ask and at what price exactly as above, but the asks wait as drafts: nothing reaches a pro. The founder gets an email at once, to every address in `OPS_ALERT_EMAILS`, with what the family wants (occasion, date, time, city, kids, theme, what matters most, budget, pictures and notes, agreed price), the pros Mia picked with level and price per size (and the setup it came from), and the ask they'll get. Reminders at `founder_first_reminder_hours` (2) then every `founder_reminder_every_hours` (4), never in the quiet hours (`package_review.quiet_from`–`quiet_until`). With no answer after `founder_auto_send_hours` (12; moved to the end of the quiet hours if it lands in them) Mia sends them as planned and emails the founder that she did. Before sending, in `/ops/bookings/:id` the founder may: change a price for any size (above $0, never above the family's agreed price for that area, so MastiPop never pays a pro more than the family pays; a short reason when it differs from the pro's list price, kept with the ask); remove a pro; add any eligible pro not yet asked (their price comes from their own list, as for Mia's picks); add a note the pros see in the app and the email (never the family's name, contact or budget). The WhatsApp or text alert keeps its set wording. Send sends every draft once. Pros asked later, after declines, go out without waiting.
15. **Photography add-on** (Dec 13): offered, switched off, on every package with an eligible photographer, unless the host chose Don't need.
16. **Rough estimate before the pros are asked** (principal model, 2026-12-14, intake step 6h). For each photo-based area with pictures, code works out an estimate on the high side: the highest public price among eligible pros for the nearest size of that category (`pricing.estimate`), rounded up to $25. Mia says it as "A design like this usually costs about $X. Does that feel OK?" **Seems OK** → that's the area's **agreed price**. **Feels high** → Mia offers the category's middle price and a field for their own number; what they pick is the agreed price. Pros whose public price for that size is above the agreed price are not asked.
17. **Line price (principal model).** For a quoted line: **host line price = the agreed price** (rule 16), as long as it is at least the pro's quote; never above it. With two decor sizes, the agreed price is for the size the estimate was given for (the fuller one), and the smaller size is priced at the same share of it as the pro's two quotes. For a line built from rate cards (no pictures): host line price = the pro's public price for that package (unchanged). Never below the pro's quote, so MastiPop never sells at a loss. Rounded up to the whole dollar.
18. **Choosing among quotes (principal model).** Only confirmed answers count (rule 14). Code ranks them first by how close they'll look (**as it is › small changes**; large changes are never picked), then by the family's top priority as in rule 14. Among quotes that do the same job for the family (same answer, same closeness, founder level within one step), it prefers the **lower quote**, which is the higher margin for MastiPop at the same price to the family. Example: pro A quotes $500, pro B $550, both "almost the same" and both Standard; the agreed price was $600 → A is picked, the family pays $600, A is offered $450 (10% commission), MastiPop keeps $150. A margin target (`pricing.target_margin_pct`) is a tie-break only; it never raises a price above the agreed price.

### 1.5 Budget options (intake step 7)
After priorities, code works out **3–4 budget options** for exactly what the host picked (for example: essentials, the full wish list, the full wish list with upgrades), each a range from eligible vendors' real price sheets. Mia says: *"For a party with everything you picked, packages usually come to $X–$Y."* Once at least **10 completed parties** exist, the basis switches to real host totals for similar parties, and only then may Mia say "families who planned a party like this spent…". Per-gift return-gift ranges (3 options) are worked out the same way.

### 1.6 Class A baker: direct payment (pilot)
- The package line says "Home baker, vetted by MastiPop. Paid directly to your baker."
- After booking, the host sees a **Pay your baker** screen: the baker's display name, the amount and the Zelle details, available only after BOOKED and only for that payment. The host taps **I've paid**; the baker taps **Received** in the app. Both are logged; the cake job is confirmed when the baker confirms.
- Schedule and amounts follow §2 on the cake line alone ⚠️ (default; open question R3).
- The founder sees unconfirmed direct payments in the ledger. Zelle shows the payee's name; this exposure is accepted for Class A bakers only (`decisions.md`).

### 1.7 Worked examples (use as test cases)
| # | Input | Expected |
|---|---|---|
| P1 | One vendor, quote $1,000 | vendor offer $900; host line $1,000; fee $0 (off); host total $1,000; MastiPop earns $100 |
| P2 | Activity only, quote $300 | vendor $270; host line $300; fee $0; host total $300; earns $30 |
| P3 | Quote $299.50 | host line $300 (ceil dollar); vendor $269.55 |
| P4 | Quote $400, recorded public price $350 | package not eligible; `quote_above_public` flag |
| P5 | Fee bands with fee **on** | total $499.99 → $50; $500.00 → $75; $999.99 → $75; $1,000.00 → $100 |
| P6 | Tiered $525 / 15 kids / +$15, 18 kids | $570 |
| P7 | Hourly $120, min 1.5 h, 1 h asked | $180 |
| P8 | Per head $6, 14 kids | $84 |
| P9 | Weights: budget left $600, two categories rated 5 and 3 | shares 7:2 → $466.67 and $133.33 |
| P10 | Class A cake $150 in a $1,000 package | host total $1,000; MastiPop collects $850; host pays baker $150 directly; commission on cake $0 |
| P11 | Must-have magician $300, firm budget $250 | no package auto-built; Mia explains the gap and shows what fits |

## 2. Host payments and cancellations (alpha: Zelle to MastiPop, recorded by hand)
- Hold my date: **a tap in the alpha** (launch: $25 refundable, credited to the deposit).
- **20% deposit at booking**, **50% at T−3**, **30% on party day** (due by 09:00 ⚠️ R2). The party-day amount is the remainder, so the three add up exactly.
- Reminder for the T−3 payment at **T−4**; for the party-day payment, the evening of T−1.
- Hosts pay MastiPop by Zelle; the founder records each payment in the ledger. Class A cake is paid to the baker directly (§1.6).
- A failed or late payment alerts the founder. It never cancels the party on its own.

**Cancellation by the host**
| When | Result |
|---|---|
| Within 24 h of booking | full refund of the deposit |
| After 24 h, before the T−3 payment | deposit kept; nothing more charged |
| After the T−3 payment, before party day | refund 25% of the T−3 payment ⚠️ (default; open question R1) |
| On party day | no refund; the party-day 30% is still owed |

Vendors keep any payout already sent to them when a party is cancelled.

**Worked examples ($1,000 host total)**
| # | Case | Expected |
|---|---|---|
| M1 | Schedule | $200 at booking; $500 at T−3; $300 on party day |
| M2 | Schedule, total $1,234.56 | $246.91; $617.28; $370.37 |
| M3 | Cancel 10 h after booking | refund $200 |
| M4 | Cancel at T−10 | refund $0; MastiPop keeps $200 |
| M5 | Cancel at T−2 (paid $700) | refund $125 (default R1) |
| M6 | Cancel on party day | refund $0; $300 still owed |

## 3. Vendor payouts
Payouts are stated as a percent of the **pro's own price** (their quote), not of what they receive (founder, 2026-12-14). Together they are everything the pro receives: price − 10% commission = 90%.
- **20% of the price within 24 hours of the booking being confirmed** (after the host's free-cancel window).
- **70% of the price on party day** (the rest of what the pro receives, so the cents always add up), after the vendor marks the job done **and** sends the setup photo, **and** the host's party-day payment is recorded. The founder can override the last condition with a reason.
- A founding pro still in their 0% period gets 20% of the price first and the rest (80%) on party day.
- If the party is cancelled, the vendor keeps the first payment if already paid. Nothing more is owed.
- Config: `vendor_payouts.first_pct_of_price`, `final_pct_of_price`; the config check refuses values where first + final ≠ 100 − `commission.vendor_pct`. Code: `vendorPayouts()` in `src/money`.

| # | Input | Expected |
|---|---|---|
| V1 | Quote $1,000 | pro receives $900: $200 within 24 h, $700 on party day |
| V2 | Quote $299.50 | receives $269.55: $59.90, then $209.65 |
| V3 | Quote $333.33 | receives $300.00: $66.67, then $233.33 (party day is the remainder) |
| V4 | Founding pro at 0%, quote $300 | receives $300: $60, then $240 |
- Alpha: Zelle by hand. The ledger shows due items; the founder taps Mark paid, which sends `payout_sent`.

## 4. Timers and windows
| Rule | Value |
|---|---|
| Minimum notice for a new booking | 14 days |
| Package prices valid | 7 days from when shown |
| Promise to confirm vendors | Hold my date + 24 h, moved out of night hours |
| Alert founder if a category is still open | 2 h before the promised time |
| Vendor reply window | **4 daytime hours**; daytime = 8:00–21:00 PT |
| Reminder to the vendor | halfway through the reply window |
| Vendors asked per category | one at a time, up to **3** |
| "Price too low" last call | next day 10:00 |
| Two "price too low" taps for one kind of job | alert the founder to review that price sheet |
| Vendor hold lasts | until the host books, or **48 h** after every vendor has confirmed (reminder to the host at 24 h) |
| Photo-check round with the host | host asked at once; reminder at 12 daytime h; founder alerted at 24 h; vendor's hold is kept meanwhile |
| Small changes allowed until | **T−7** (and only if the vendor can do them) |
| Details/headcount check | T−7, 10:00 |
| Host payment reminder / due | T−4 / T−3 (50%); T−1 evening / party day 09:00 (30%) |
| Vendor 20% payout due | BOOKED + 24 h |
| Reconfirm | T−1 10:00, reminder 15:00; no reply by 18:00 → founder calls; by 20:00 → backup vendor |
| Arrival | no "Arrived" 20 min after the window opens → alert founder |
| Feedback | T+2 |
| Venue nudge | venue still tentative or pending 48 h after intake, then weekly until booked |
| Saved package check-in (invite-first offer) | 48 h after save with no hold |
| Pro calendar parts of the day | morning 08:00–12:00, afternoon 12:00–17:00, evening 17:00–22:00 (Pacific; `pro_calendar.day_parts`) |
| Google busy time that makes a part busy | at least **60 min** inside it (`min_busy_minutes`) |
| Google Calendar read | on connect, on "Check Google now", then every **24 h** (`sync_every_hours`), **180 days** ahead (`horizon_days`) |
| Days a pro can mark busy | today to 180 days ahead; the calendar shows **4 months** (`months_shown`) |

**Daytime-hours examples (test cases)**
| # | Ask sent | Reply-by |
|---|---|---|
| T1 | Sat 10:00 | Sat 14:00 |
| T2 | Fri 19:00 | Sat 10:00 (2 h Fri + 2 h Sat) |
| T3 | Sat 22:30 | Sun 12:00 |
| T4 | Sun 20:30 | Mon 11:30 |

## 5. Who sees what
| Data | Host | Guest | Vendor | Founder |
|---|---|---|---|---|
| Vendor name, contact | ❌ (vendor type only, e.g. "Home baker, vetted by MastiPop"); exception: a Class A baker's display name and Zelle details on the Pay your baker screen after booking | ❌ | own | ✅ |
| Vendor rate, quote, commission | ❌ (Mia never says a pro's name, details or price) | ❌ | own | ✅ |
| What the family pays, MastiPop's margin | own price only (never the margin) | ❌ | **never** | ✅ |
| Pro's past work photos | ✅ without the pro's name, for the pros picked after the quote round (flow 10) | ❌ | own | ✅ |
| Host budget | own | ❌ | ❌ | ✅ |
| Host contact | own | ❌ | **never** (Mia relays questions) | ✅ |
| Full venue address | own | after RSVP, and only once the venue is booked | after the job is **booked** | ✅ |
| Area/city | ✅ | ✅ | ✅ in the offer | ✅ |
| Inspiration photos, theme, host notes | own | theme only | ✅ in the offer and the job | ✅ |
| Guest list and allergies | own | own RSVP | counts and allergies only | ✅ |

## 6. Inspiration photos and the photo check
- Hosts are steered to **pick** photos from vendors' real portfolios. A picked photo is tagged to its vendor and needs no check when offered to that vendor.
- A **host-uploaded** photo always needs the vendor's photo check before the job can be accepted: *as is*, *with changes* (exact comments), or *not this design* (what makes it hard). A vendor can't reject outright.
- Mia takes the vendor's comments to the host, word for word in substance. She may show an **edited illustration** based on the comments (labelled "Illustration based on your vendor's notes"), or offer one of the vendor's own photos instead.
- Accept unlocks only once the host agrees. The agreed version plus the list of agreed points is stored on the job and shown on the booked job.
- The same check applies to any category that takes a reference photo: decor, cake designs, face-painting styles, return-gift crafts.

## 7. Accounts and sign-in
**Hosts** (updated Nov 12, 2026; flow 06):
- No account to start planning. Waitlist parents sign in with the single-use link in their invite email (7 days), else an email code.
- One optional early save during intake (email only, no code), offered once when occasion and date are known.
- Required before the package is shown: email verified by a 6-digit code. Phone at booking.
- Host codes: 6 digits, expire in 10 minutes, 5 tries, then a 15-minute lock. Session: 30 days on the device.

**Vendors:**
- Sign-in is a 6-digit code to the verified phone (SMS), with email as the backup. Tell them where the code went.
- Session lasts 60 days on that device. WhatsApp links use a single-use deep-link token that expires in 24 h and opens only that job.
- Re-verify (a fresh code) before changing phone, email or payout details, and when signing in on a new device after 30+ days.
- Codes: 6 digits, expire in 10 minutes, 5 tries, then a 15-minute lock.
- Sign-in is by email only while texts are off (`vendor_signin_by_text`). Any unused code from the last 10 minutes works; the 5 tries count across them.
- Sends: at most 5 an hour per number or email, counting only sends the provider accepted; at most 30 an hour per network address (`otp_max_sends_per_hour_per_ip`). Resend works again after 30 seconds.

**Vendor P0: required before the first job offer**
1. Full legal name (private) and display name (shown to hosts, e.g. "Priya S.")
2. Verified mobile number (code)
3. Verified email (code)
4. Home ZIP and service area (miles or cities)
5. At least one service with a price (rate card, import, or chat)
6. Work proof: a link, or **3+ photos**. If the photos look too alike to show the vendor's range, Mia asks for a few more, naming what's missing (for example "a backdrop" or "an outdoor setup")
7. Checkbox "I'm 18 or older"
8. Tap "I agree" to the partner terms (10% commission, payout schedule, reply time, no direct deals)
9. Job alerts by text or WhatsApp, the pro's choice (choosing one is the opt-in; WhatsApp also needs it for business-initiated templates). Changed Dec 3, 2026 (founder: many pros don't use WhatsApp)
10. Bakers only: which permit they hold (CFO Class A · CFO Class B · retail/commercial permit · none), with a photo of it

Collected at first accept, before the booking is confirmed: payout details (Zelle in the alpha). **ID check: the founder checks ID by hand in the alpha** (recorded as `id_checked_at`); Stripe Identity at first accept in the beta.

## 8. Vendor onboarding status
STARTED → PROFILE_DRAFT → TERMS_ACCEPTED → PRE_VETTED (Pass · Review · Not yet) → IN_REVIEW → APPROVED · NEEDS_INFO · DECLINED → ACTIVE (first job accepted). See `data-model.md`.

### 8.1 Onboarding numbers (slice 2, `config.vendor_onboarding`)
| Rule | Value |
|---|---|
| Terms version recorded with I agree | `2026-12-07` (founding-pro line removed; `2026-12-03` added it; `2026-11-18` before) |
| The one reminder after a quiet spell | 24 h after the last activity, at most 1 |
| Largest photo or document | 3.9 MB per file (photos are resized on the phone first; Vercel's request limit is 4.5 MB) |
| Photos showing range | 3+ photos with at least 2 different setups (identical files count once) |
| Launch area | ZIP prefixes in config: the whole Bay Area (decided Nov 20, R10); outside it the profile is saved and waitlisted |
| Travel fee | `{free_cities?, free_miles?, fee_outside_cents?}`, e.g. free inside Fremont, $20 outside |

## 9. Pre-vetting minimums (Mia's Pass)
**Founder vetting order (Nov 20): the alpha vets every pro by hand.** First, that they are who they say they do: the founder opens the Instagram, Facebook page or website they shared and confirms it's theirs (`vendor_sources.owner_checked_at`). The report's first check, `page_owner`, shows the link, the name they gave and whether the handle looks like it; Mia never says a page is verified. With no link, the founder checks the person and their photos. ID is checked second, before the first job.

At least one complete service with a price; at least 3 photos per service showing some range; no unexplained photos found elsewhere online; Mia's quality average ≥ 3 of 5; quote not above the vendor's public price; category documents in place (bakers: CFO Class A or B, or a retail permit; jumpers: whether they have liability insurance (asked, never required; noted for venues that ask); face paint: cosmetic-grade; slime: borax-free); inside the launch area; terms accepted. **Mia never approves. The founder does.**
