# 09 · Ops console (`/ops`)

> Status: DRAFT from Vision doc §Ops console. Founder-only (allow-list of emails, plus a fresh code on each new device).

## Screens
| Screen | Shows | Actions |
|---|---|---|
| Today | promises at risk, photo checks waiting, payouts due, flags | jump to item |
| Vendor approvals (**New pros**, `/ops/review`, built Dec 3) | every pro who signed up in the app: sign-up date, sent-for-review date, status, WhatsApp or text; grouped Waiting for you · Asked for more · Still signing up · Approved · Declined. Visits nobody answered (blank drafts) aren't listed; a line gives their count, with **Clear N older than a day** (Dec 8). One pro: contact details, shared page, photos and documents (open to reverse-search), story, areas, prices, Mia's report, the message thread | Page is theirs · Ask for more (pick a ready-made message from `config/pro-review-presets.json`, or write your own; to the pro by their channel plus email; they answer in the app, which puts them back in review) · Approve · Decline (with an optional note) · Remove this pro (Dec 7: delete if no jobs yet, else hide and wipe contact details; the confirm names the pro) |
| Package review (`/ops/bookings/:id`, built Dec 10; decisions 2026-12-10) | Mia's first pick for a party, **before the parent sees it**: booking #, party, budget, the promise time (48 h); per area the pro and option, what the parent pays and the pro gets, the pro's level and tags, Mia's reasons, and every other priced option with what stands in its way (Busy that day · Doesn't serve … · Up to N kids · Needs N days' notice · Doesn't match what the host asked for); your past decisions on this booking | Change pro / Assign a pro (pick any priced option, tap reasons, optional note) · Remove an area (the parent sees "We're finding you one") · **Approve and send to the parent** (optional note for Mia). After the hold and before every pro has said yes: swap a pro only at the same price or less (the old pro's job is cancelled, the new one asked). Every change is a new package version and a `package_decisions` row with what you saw, for Mia to learn from |
| Job asks (on `/ops/bookings/:id`, built Dec 21) | **Job asks waiting for you**: per area the family's agreed price, each pro Mia plans to ask with level, style tags and price per size (their setup, and any change you made with its reason), removed pros, when Mia sends them on her own; after sending, who sent them and when, and each ask's state | Change price (up to the agreed price; reason when not their list price) · Remove a pro (optional reason) · Add an eligible pro · Note to the pros · **Send N asks now** |
| Package approvals (Bookings, `/ops/bookings`) | every package in review, with the parent, held or booked, newest first, with a count waiting for your review; held package as the host sees it, plus vendor cost, commission | Review and approve · Approve and ask the pros · Pro said yes · Record payment |
| Pro level and tags (on a pro's page in Pros and prices and in New pros, built Dec 10) | per category the pro serves: level (Premium · Standard · Budget · Trial) and tags by type (Style · Price tier · Best for · Working notes), suggested words plus your own | tap to set; only the founder sees them; changes logged in `ops_audit` |
| Inbox | unclassified free text, photo-check rounds past 24 h, change requests | Reply as Mia (reviewed) · Tap outcome |
| Booking timeline | every transition, message, approval and model call, in order | Override (through `transition()`, reason required) |
| Money ledger | host payments (20% · 50% · 30%) due and received; payouts waiting, due and paid; Class A direct payments with host and baker confirmations; refunds due | Record payment · Record refund · Mark paid (sends `payout_sent`) · Release 80% early (reason required) |
| Vendor ID | vendors awaiting the alpha ID check | Mark ID checked |
| Vendors / Hosts | search and detail | edit with an audit row |
| Pros and prices (`/ops`, slice 7a; approved pros by category Dec 21) | **Approved pros** first: every pro in APPROVED or ACTIVE, whether they signed up in the app or were added here (not removed or test pros), one row per category they serve, grouped Decor · Cake · Activities · Photos · Return gifts · Rentals · Makeup · Hair; each row: name, contact, how they joined, level (Premium first), tags by type, areas, number of prices, when approved. Then the rate-card table of pros added here | Filter by category · search by name, email, city or tag · open a pro (app pros open in New pros, added pros in their price page) · Add a pro · Add, edit or remove a price · Import the workbook (Vendors and Options tabs as CSV: check first, then Import) · Download both tabs |
| Family chats (`/ops/chats/families`, built Dec 21) | every family who chatted with Mia, latest message first (latest 200): parent name or Anonymous, email, booking # and state, party date, messages, last message. One chat: every line in order (Mia · Parent, with times), and what MastiPop emailed or texted them in between (sign-in codes left out; "test mode" when not really sent) | search by parent's name, email or booking # · open the booking |
| Pro chats (`/ops/chats/pros`, built Dec 21) | every pro who chatted with Mia or was asked about a job (not test pros), latest first: name, contact, status, chat messages, job asks, last activity. One pro: **job asks**, newest first, each with booking #, area, state, sent and reply-by times, the price sent per size with the setup it came from and whether Mia or the code rule matched it, free that day, each picture's answer, their own words, small or large, Mia's words for the family, and every state change; then the sign-up chat with Mia and every message sent to them (job alerts, reminders, review asks) in order | search by pro's name, email or phone · open the pro · open the booking |
| Parents waitlist (`/ops/waitlist`, built Dec 8) | every parent who joined at /waitlist, newest first: name, email, mobile, city (the typed one for Other), party month, source and tags, OK to email news; counts by city, party month and source. The old pros' waitlist rows aren't listed | Download CSV |
| Workshops (`/ops/workshops`, built Dec 7) | everyone who signed up on /workshops, newest first: email, what they teach, city, source and tags, and the optional answers (teaching today, hardest right now, where they'd host, mobile); counts by source, subject, city and stage | Download CSV |
| Model config | `model_config` rows | change model or rollout (logged) |
| Host funnel | where hosts drop off, step by step, and what they did on each screen (see below) | filter · open a host's journey · mark followed up |

## Host funnel (added Nov 12, 2026)

**Goal:** see where parents leave and how they use each screen, so the founder can follow up within 24 h in the pilot and fix the step that loses the most people.

**Two data sources, on purpose:**
- **Counts come from our own records** (`bookings`, `transitions`, `funnel_events` written by the server). This is operational data, so it's complete, including visitors under Do Not Track, and it's tied to the booking.
- **Screen interactions** (clicks, toggles, time on a screen) come from the same `funnel_events` table but are sent from the browser, so they follow the analytics rules: skipped under Do Not Track or Global Privacy Control, no cookies. These numbers can undercount; the screen says so.
- PostHog stays for ad-hoc analysis; the ops console doesn't depend on it.

**1. Funnel view** (default: last 30 days)
Stages, in order: site visit → intake started → intake steps 1–13 (each step its own bar, skipped steps excluded) → early save (offered · accepted) → package gate shown → email verified → package viewed → Hold my date → vendors confirmed → Book → deposit received → party delivered.
- Each bar: count, % of the previous stage, % of intake starts, and median time to reach it.
- The biggest drop between two neighbouring stages is highlighted.
- Filters: date range, source (waitlist invite link · QR · social · referral · direct, from `source`/`utm`), city, occasion, device (phone · desktop).
- With fewer than 20 hosts in a stage, show counts only, no percentages (too few to compare).

**2. Step detail** (click a bar)
- Median and 90th-percentile time on the step.
- Left here: how many sessions ended at this step, and how many of them came back later.
- "Not sure yet" and skip rate; edits made to this field from the summary.
- What hosts typed to Mia at this step (most recent 20 free-text messages, child names masked), to spot confusing questions.
- Errors on the step (validation failures, tool errors, code-send failures).

**3. Screen usage** (package, sign-in, booking and invite screens)
- Views, unique hosts, median time on screen.
- Taps on each control, e.g. on the package: add-on switches, activity swaps, "Ask Mia", share, photo opens, leave sheet (Keep looking · Email me my package), Hold my date.
- Scroll depth: did they reach the total and the Hold button?

**4. Host journeys** (the pilot's working list)
One row per intake: host name or "Anonymous", source, furthest stage, last active, email known (yes/no), followed up (yes/no).
- Saved lists: "Has email, no hold after 48 h" · "Left at the package gate" · "Started today" · "Anonymous, left mid-intake" (for counting, not contact).
- Opening a row shows the timeline: every event and transition in order, with the chat transcript beside it.
- Action: **Mark followed up** with a note (writes an `approvals` row, gate `follow_up`). Contact details show only for hosts who gave an email.

**Privacy:** events never carry a child's name, the address or free text beyond the 20 masked messages above; anonymous sessions are kept for 90 days, then deleted unless an email was added.

## Acceptance criteria
- **Approved pros (Dec 21):** given pros in APPROVED and ACTIVE (from the app and added in /ops) and others IN_REVIEW, DECLINED, removed or test, then only the first are listed, once per category they serve, with level and tags; sample pros only off the live site.
- **Chats (Dec 21):** given a family's chat, then it's listed and found by the parent's name, email or booking #, and opens in order with what was sent to them; sign-in codes never show. Given a pro asked about a job, then their log shows the price sent per size and its setup, their answers and words, Mia's words for the family and every state change; found by name, email or phone. Only the founder can open either (sign-in checked by every action).
- Package review (decisions 2026-12-10): when a parent finishes planning, Mia's pick is saved and the booking waits in `PACKAGE_REVIEW`; the parent sees "Your package is on its way… by {time}" (48 h) and no prices. The founder gets an email at once to `OPS_ALERT_EMAILS` (default `OPS_EMAILS`) and a text to `OPS_ALERT_PHONE` (held until texting is set up), each with the booking # and a link to `/ops/bookings/:id`.
- Reminders: 8 h after the review started, then every 4 h until approved; none between 11:30 pm and 8 am Pacific (moved to 8 am); after the 48 h promise the subject says Overdue. They stop once the package is approved.
- Only the founder can move `PACKAGE_REVIEW → PACKAGE_SHOWN`; approving emails the parent a one-tap link straight to the package (`package_ready`).
- Assign, replace and remove each save a new package version (a stale screen is turned away) and a `package_decisions` row with the reasons tapped, the note, the party and every option the founder saw. A quote above the pro's public price or a baker without a permit is never offered, even to the founder.
- After the hold, a swap that costs the parent more is refused with the difference; a cheaper or same-price swap cancels the old job and asks the new pro.
- Blank drafts: opening /pro saves nothing, so no row appears until the first answer; older blank drafts (STARTED, no name, phone or email, nothing typed to Mia) are hidden from the board, and Clear removes those older than a day.
- Remove a pro: with no jobs, offers or photo checks, the pro and everything about them is deleted, photos included; with any, they're hidden, contact details, photos, chat and sign-ins are deleted, and jobs, payouts and the state log stay. Either way they leave the board and the package builder, their sign-ins stop working, the same phone can sign up again, and `ops_audit` records the founder.
- Every action writes an `approvals` or `transitions` row with the founder as actor.
- An override can't skip the transition table unless "force" is ticked and a reason is given; both are logged.
- Mark paid requires a reference (Zelle confirmation) and amount; the amount must equal the due amount, or note why.
- A party-day payout can't be marked paid while it's waiting on the host's party-day payment, unless the founder overrides with a reason.
- A direct payment not confirmed by both sides within 24 h raises `direct_payment_unconfirmed`.
- The approval screen loads in under 2 s with 50 pending items.
- Nothing in `/ops` is reachable without the allow-list; the API checks it too.
- Given 10 hosts start intake and 4 reach the package, then the funnel shows 10 → … → 4 with the step where the other 6 stopped, including hosts with Do Not Track on.
- Given a host returns after leaving, then their session counts once and moves to the stage they reached.
- Given fewer than 20 hosts in a stage, then that bar shows a count and no percentage.
- Funnel events never contain a child's name, address or phone; a test checks event payloads against an allow-list of fields.
- The funnel view loads in under 2 s with 5,000 sessions.
