# Decisions

Newest first. One line each: the decision, then why. Add a row whenever a build choice is made.

| Date | Decision | Why |
|---|---|---|
| 2026-11-12 | Page speed is judged on real visitors (Vercel Speed Insights, cookieless, off under DNT/GPC, URLs sent without query tags); the CI Lighthouse LCP check warns instead of failing, while layout shift and accessibility still fail the build | the lab score sits at ~2.33 s on a fast Mac and ~2.50 s on GitHub's slower runners, so it failed at random; font trimming didn't move it |
| 2026-11-11 | Emoji are allowed in emails (the founder's waitlist templates use them); the site and apps stay emoji-free per design-tokens.md | founder's design choice for email |
| 2026-11-11 | Waitlist confirmation emails become short, visual HTML (host pink, vendor marigold) with a plain-text fallback; both ask for a reply (party date / Instagram + rate card). Templates in `docs/email-templates/` | nobody reads long text emails; replies help inbox placement and show who to invite to the pilot first |
| 2026-11-11 | Live waitlist confirmed end to end: sign-ups save to `mastipop-prod` and confirmation emails send through Resend (domain verified) | first emails failed on an invalid Resend key; fixed with a fresh sending-only key |
| 2026-11-10 | Vercel connects to Supabase through the transaction pooler (`aws-1-us-east-1.pooler.supabase.com:6543`), never the direct address | Supabase's direct address is IPv6-only and Vercel has no IPv6; this caused the first live sign-up failures |
| 2026-11-10 | Pilot contact and work email is mastipopadmin@gmail.com: site footer, privacy page, reply-to on every email, and sign-ups for service accounts. Emails are sent from hello@mastipop.com (verified in Resend) with reply-to the Gmail address; Google Workspace is optional in the pilot | founder decision; replies work without a business mailbox |
| 2026-11-10 | `mastipop-prod` lives in Supabase US East (N. Virginia), next to Vercel's default function region (iad1); staging to be created in the same region | low latency between site and database |
| 2026-11-10 | A failed waitlist confirmation email never fails the sign-up: the row is saved, the visitor sees the thank-you, the error is logged | the sign-up is what matters |
| 2026-11-10 | Mia is pink (#D6336C) on the host website and marigold on the vendor app; replaces "Mia marigold on both apps" from Q9 | each app's Mia matches its lead colour; host stays pink-led |
| 2026-11-10 | Host prototype (`docs/prototypes/host-app/Main.dc.html`) updated to flows 02–04 and is the latest visual reference; Oct 19 version archived | code builds from the current flow, not the old intake order |
| 2026-11-10 | Waitlist "Send me updates" is ticked by default; parents can untick it. Every update email carries an unsubscribe link (US CAN-SPAM). Party month must be this month or later (Pacific) | founder's call: most people joining want updates; past months were accepted by mistake |
| 2026-11-10 | Waitlist copy and look ported from the Nov 9 prototype; forms follow flow 01 (city chips, party month, required vendor phone) plus an optional "City, if Other" field; parent thank-you "You're on the list.", vendor "Thanks!" | Q17; city "Other" needed somewhere to type |
| 2026-11-10 | A repeat waitlist email (any capitals) shows the same thank-you, adds no row and sends no second email; parents and vendors are separate lists | no duplicates, no spam |
| 2026-11-10 | Waitlist spam guard: a hidden field bots fill; they see a thank-you and nothing is saved | no captcha friction for real people |
| 2026-11-10 | The page shows the promise line and a short FAQ (also as FAQ structured data); the deposit % on the page is read from config | search and AI answers; no hard-coded numbers |
| 2026-11-10 | PostHog runs in memory only (no cookies or storage), no autocapture or screen recording, and not at all under Do Not Track or Global Privacy Control; loaded only after the page | flow 01: no cookies beyond analytics; respects DNT |
| 2026-11-10 | Live email goes through Resend's HTTP API (no SDK) only when SEND_MODE=live in production; SMS and WhatsApp stay off until slices 2 and 4 | hard rule 9 |
| 2026-11-10 | Lighthouse (mobile, simulated 4G) runs in CI: LCP ≤ 2.5 s, CLS ≤ 0.1, accessibility ≥ 95 | flow 01 acceptance criteria; first local run: LCP 2.34 s, CLS 0 |
| 2026-11-10 | Slice 0 built on Next.js 16 (App Router, `src/` folder), Tailwind 4, Drizzle, postgres.js, zod, Vitest 5, Playwright; SQL migrations are the source of truth and Drizzle mirrors them | current stable versions; integration tests catch any mismatch |
| 2026-11-10 | `transition()` reads guard facts (venue status, photo checks clear) from the database itself; only the founder may `force`, with a reason, and it's logged | callers can't claim a guard is met; overrides stay auditable |
| 2026-11-10 | Who may make each move is part of the state machines (e.g. only the founder approves vendors and packages; Mia never holds, books or accepts) | enforces hard rules 1 and 3 in code |
| 2026-11-10 | RLS is on for every table with no policies yet; the server connects as the database owner; each slice adds narrow policies | safe default: the public API sees nothing |
| 2026-11-10 | Cancellation maths: work out what the host owes at the moment of cancelling, compare with what they've paid; party-day 30% is the remainder so instalments add up exactly | matches business-rules.md §2 and M1–M6 |
| 2026-11-10 | `pg_cron` hookup deferred to slice 2 (first real timer); slice 0 ships the runner and its tests | nothing to schedule yet |
| 2026-11-10 | Meta business verification and the WhatsApp sender wait until the MastiPop LLC is registered (about a month); WhatsApp stays on the fake adapter until slice 4 | verification needs the legal entity's documents |
| 2026-11-10 | Host intake is venue first: booked → details; not booked → ZIP, occasion, date, time of day, venue options with booking steps or phone, and a tentative pick so intake carries on (flow 02). Hold allowed with a tentative venue; Book needs a booked venue | the venue decides what's possible; hosts shouldn't stall while they book it |
| 2026-11-10 | Mia listens first: builds around the host's own ideas, suggests only when asked; theme ideas up to 5 with one recommended; gender optional (Boy · Girl · Skip); parents asked for 1st/2nd birthdays | the package must feel like what the host wanted, not Mia's taste |
| 2026-11-10 | Priorities (must have · nice to have · don't want · don't mind, plus return-gift style and per-gift range) come before budget; budget shown as 3–4 options from real price lists, "packages usually come to $X–$Y", firm vs flexible saved; "families spent" only after 10 completed parties | honest numbers; the host sees what their wish list costs before naming a figure |
| 2026-11-10 | Flat 10% commission from vendors; no tier (Q2) | lets us promise hosts "You pay what vendors charge. No MastiPop fees for you." |
| 2026-11-10 | No host planning fee in the pilot or the beta (Q18, extended); bands kept in config, switched off | the promise above; simpler first parties |
| 2026-11-10 | A vendor's MastiPop quote may not exceed their public price (blocked, founder override with reason) | keeps the price promise true |
| 2026-11-10 | Host pays MastiPop by Zelle: 20% at booking, 50% at T−3, 30% on party day by 09:00 (Q6, Q11). Full refund within 24 h of booking; then the deposit is kept; after the T−3 payment, 25% of it refunded (to confirm, R1); no refund on party day and the 30% is still owed | cash collected runs ahead of payouts; clear rules |
| 2026-11-10 | Vendor payouts by Zelle: 20% 24 h after booking, 80% after job done + setup photo + host's party-day payment; vendors keep paid payouts if a party is cancelled | protects vendors from late cancellations and MastiPop from paying before it's paid |
| 2026-11-10 | Cake is in the package (Q15). Bakers declare their permit at onboarding. CFO Class B or retail permit → paid through MastiPop, 10% commission. CFO Class A → paid directly by the host, no commission, both sides confirm in the app. No permit → not eligible | Class A covers direct sales only; lawyer to confirm |
| 2026-11-10 | Class A baker's display name and Zelle details shown to the host only on the Pay your baker screen after booking | the one accepted exception to hidden vendor contacts; Zelle shows the payee's name anyway |
| 2026-11-10 | Vendors never get the host's phone or contact details; full address at BOOKED (Q7) | Mia relays; protects hosts and the marketplace |
| 2026-11-10 | Invites: drafted by Mia after booking, host approves the design and sends from their own phone (share sheet) or has MastiPop email typed addresses; invite-first offered by email 48 h after a saved, unbooked package (Q8) | MastiPop can't message guests who haven't opted in; iPhones don't share contacts with websites |
| 2026-11-10 | Instagram/Facebook via Meta login is the goal (Q10); alpha reads public posts, websites, photos and rate cards; Meta app review started when convenient | many vendors use personal accounts; review takes weeks and isn't urgent |
| 2026-11-10 | Vendor ID checked by hand by the founder in the alpha; Stripe Identity at first accept in the beta (Q4) | no Stripe in the alpha |
| 2026-11-10 | Vendors accept only in the app; WhatsApp alerts link to the job (Q5) | commitments by tap, with full context |
| 2026-11-10 | Work proof: at least 3 photos; Mia asks for more when they look too alike (Q12) | low barrier, but enough to judge range |
| 2026-11-10 | Background checks: optional badge in the beta (Q13) | not needed for the alpha's hand-picked vendors |
| 2026-11-10 | Host line prices round up to the whole dollar (Q16) | clean prices |
| 2026-11-10 | Port the Nov 9 waitlist page's copy and look; forms follow flow 01; no emoji; example chat shows only what MastiPop offers (Q17) | it already looks right; the forms needed to match the data model |
| 2026-11-10 | ~~Host pink #D6336C; Mia marigold on both apps; no coral (Q9)~~ Mia colour superseded same day (pink on host) | one Mia everywhere |
| 2026-11-10 | mastipop.com is the primary domain (Q3) | the waitlist already uses it |
| 2026-11-10 | Stack confirmed: Next.js + Supabase + Vercel + Twilio + Resend + Claude API (Q1), with the changes below | |
| 2026-11-10 | Server code uses Drizzle over a direct Postgres connection; migrations are SQL via the Supabase CLI | `transition()` needs the state change and its log row in one transaction, which the Supabase JS client can't do |
| 2026-11-10 | Local dev runs Supabase in Docker Desktop; Node 24 LTS + pnpm | tests and dev never touch a cloud database |
| 2026-11-10 | Vercel Hobby while building, Pro ($20/month) before mastipop.com goes public | Hobby is for non-commercial use only |
| 2026-11-10 | Sign-in is our own auth module: Twilio Verify for SMS codes, Resend for email codes, our code for lockout, rate limits, device sessions, step-up and deep links; server issues Supabase-compatible JWTs so RLS still applies | Supabase's built-in phone login can't do the lockout, per-device 60-day sessions, step-up or single-use job links in `business-rules.md` §7 |
| 2026-11-10 | Timers use a `scheduled_jobs` table run every minute by Supabase `pg_cron`, not pg-boss; hosting on Vercel | Vercel has no always-on worker for pg-boss; pg_cron is free and built in; one "process due jobs" step is easy to test with a fake clock |
| 2026-11-09 | mastipop.com starts as a waitlist for hosts (free invite to try) and vendors (contacted when sign-up opens), promoted by QR at talks | capture interest before the vendor side is ready; must look legitimate, not loud |
| 2026-11-04 | Build with focused docs in `/docs`, tests first, evals in CI | smoother build than last time; quality designed in |
| 2026-11-03 | Vendor sign-in = one-time code to verified phone, email backup, long device sessions, step-up for sensitive changes | no passwords to forget; payout details are the target to protect |
| 2026-11-02 | Job offers carry the host's inspiration photos, theme and notes; host uploads need the vendor's photo check, with no direct rejection; Mia runs a round with the host before Accept | design is a discussion, not a yes/no; protects the host's vision and the vendor's time |
| 2026-11-02 | Vendor onboarding starts as a chat, one question at a time; any one source is enough | the 5-option home felt like 5 chores to vendors |
| 2026-11-02 | Mia learns what a vendor offers from Instagram, Facebook, website, rate card or conversation; every imported item stays editable | nobody is blocked; human in the loop |
| 2026-11-02 | Name MastiPop; one brand and agent (Mia) for both apps; host pink-led, vendor marigold-led | one brand; vendor side should feel like jobs and earnings |
| 2026-10-27 | Pivot: host side is a no-install website; the vendor app is the main build | vendors feel the pain daily; hosts plan once or twice a year |
| 2026-10-27 | ~~Revenue: 10% vendor commission (5% below market average) + flat host planning fee $50/$75/$100 by package size~~ Superseded 2026-11-10 (flat 10%, no host fee) | one transparent cut; vendors paid fairly |
| 2026-10 | Orchestrator is code and makes every decision; one LLM agent in two roles only talks | money and dates must never come from model text |
| 2026-10 | Commitments by tap, never by a typed "yes" | auditability and fewer misunderstandings |
| 2026-10 | ~~Host 30% deposit / 70% at T−2; vendors 20% on booking / 80% on party day~~ Superseded 2026-11-10 (20/50/30; payouts 20% at booking + 24 h) | cash collected always runs ahead of cash owed |
| 2026-10 | ~~Cake is a direct sale from the baker, no commission~~ Superseded 2026-11-10 (by permit type) | permits and resale rules |
| 2026-10 | Postgres (Supabase) as the single source of truth; no vector DB in the MVP | structured data; exact records through tools |
