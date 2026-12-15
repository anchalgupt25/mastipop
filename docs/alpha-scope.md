# Alpha scope

> Status: reconciled with founder decisions on Nov 10, 2026.

The alpha proves the loop with real parties: **a host chats, sees one package, holds a date; vendors get fixed-price jobs and accept in the app; the founder approves and pays by hand.** It runs for 10–20 South Bay parties.

## Phases inside the alpha

| Phase | What ships | Who uses it |
|---|---|---|
| A0. Waitlist site | mastipop.com landing page, host and vendor waitlist forms, QR-friendly | Public, from talks and social |
| A1. Vendor app | Chat onboarding, login, profile, ops approval | Pilot vendors |
| A2. Jobs | Job offers, photo check, booked-job view, calendar, earnings (manual payouts) | Pilot vendors |
| A3. Host website | Intake chat (venue first), venue suggestions, package, add-ons, Hold my date, booking (Zelle, recorded by hand), My party | Pilot hosts |
| A4. Invites | Invite builder, guest RSVP page, invite-first for saved packages | Booked and saved hosts, and their guests |

## In

### Host website
- Waitlist (A0): name, email, optional phone, city, party month, and "I'm a parent" or "I'm a vendor".
- Intake chat with Mia, one question at a time, venue first, using preset chips plus free text (`flows/02-host-intake.md`).
- Venue suggestions from a curated list of South Bay venues (with booking steps or phone); the host books the venue.
- Inspiration photos from vendor portfolios. The host can pick photos, or upload one.
- One package, priced in code, with add-ons, activity and return-gift choices, a budget bar and the line "One price for your whole party. Every pro is vetted by MastiPop, and nothing is added at checkout." (principal model, 2026-12-14; the old "$0 fee" line and "You pay what pros charge" promise are retired)
- Save package by email. The host signs in by email code.
- **Hold my date** (a tap in the alpha; no payment), then the founder approves, then vendors are asked.
- **Book**: in the alpha, the host pays by Zelle (20% at booking, 50% at T−3, 30% on party day) and the founder records each payment. No card capture. Class A cake is paid to the baker directly.
- My party: what's booked, with rough timings and vendor types, never names. Small change requests until T−7.
- Invites and guest RSVP page (A4).
- Explorer view: chat and a sample plan with no account.

### Vendor app (PWA)
- Onboarding as a chat with Mia. Any one of Instagram, Facebook, website, rate card, photos or a plain chat is enough to start. Imported items are always editable.
- Sign-in by one-time code to phone (email as backup). Stay signed in on the device.
- P0 details before the first job (`business-rules.md` § Vendor P0).
- Job offer with brief, inspiration photos, theme and host notes. Buttons: Accept · Not available · Price too low.
- **Photo check** for host-uploaded photos: as is, with changes, or not this design. The vendor's comments go to the host via Mia, and Accept unlocks once the host agrees (`flows/07-job-offer-and-photo-check.md`).
- Booked and upcoming job detail: timings, guests, agreed design, notes; address the week of the party.
- Weekend availability, earnings list, and payouts marked paid by the founder (20% of the price within 24 h of booking, 70% after the setup photo; commission 10%).
- WhatsApp alerts that deep-link into the app.

### Ops console (`/ops`)
- Vendor approval: profile, Mia's pre-vetting report, Approve · Needs info · Not now.
- Package approval after Hold my date; one tap releases the vendor asks.
- Inbox for free text Mia couldn't classify, and for photo-check rounds.
- Booking timeline (every transition, message and approval).
- Money ledger: host payments received, and vendor payouts due or paid (Mark paid).
- Overrides through `transition()`, logged with the founder as actor.

### Mia (one agent, two roles)
- Host role: intake, theme and vision help, explaining the package, invites help.
- Vendor role: onboarding chat, photo-check round trip, classifying free-text replies.
- Evals for both, run in CI (`test-plan-and-evals.md`).

## Out (not in the alpha)

- Card payments, Stripe checkout, the $25 hold charge and automatic instalment charges. *Zelle, tracked by hand instead.*
- Any host planning fee (off through the pilot and the beta).
- Stripe Connect payouts. *Zelle by hand, marked paid in the console.*
- Stripe Identity ID check. *The founder checks ID by hand in the alpha; Stripe Identity at first accept in the beta.*
- Native iOS/Android apps.
- Food and catering; venue booking (venue *suggestions* are in).
- Automatic vendor approval and auto-sending of packages.
- Reading Instagram/Facebook through Meta login. *Planned: added as soon as Meta approves the app review. Until then Mia reads public posts and pages the vendor shares, websites, photos, rate cards or screenshots.*
- Automated reverse-image search. *Shown to the founder as a manual check in the approval screen.*
- Background checks. *An optional badge in the beta.*
- Vendor rules such as auto-accepting Saturday jobs.
- Multiple metros; languages other than English.

## Alpha exit (gate to beta)

From the Vision doc's MVP exit criteria, over at least 15 parties: every package delivered by the promised time, 0 day-of vendor failures, 80% of vendor asks answered within 4 daytime hours, 8 of 10 hosts would book again, and the founder's minutes per held package under 20 and falling.
