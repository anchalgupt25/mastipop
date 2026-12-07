# Open questions

Each blocks a specific slice. The default in brackets is what Claude Code builds until the founder decides. When one is answered, move it to `decisions.md`. Q1–Q18 were answered on Nov 10, 2026 and moved there.

| # | Question | Blocks slice | Default |
| --- | --- | --- | --- |
| R1 | Late-cancel refund: after the T−3 payment (50%), does the host get back 25% **of that payment** (e.g. $125 of $500 on a $1,000 party) or 25% **of the total** (half of that payment, $250)? | 8 | [25% of the T−3 payment] |
| R2 | Party-day 30% payment: what time is it due? | 8, 9 | [09:00 on party day; reminder 18:00 the evening before] |
| R3 | Class A cake paid directly: same 20 / 50 / 30 schedule paid to the baker, or does the baker set their own terms? And do MastiPop's cancellation rules apply to it? | 7, 8 | [same schedule and rules, applied to the cake line alone] |
| R4 | Do we own mastipop.ai? If yes, it redirects to mastipop.com. | 1 | [not owned; nothing to redirect] |
| R5 | Lawyer: vendor agreement (non-solicit wording), pilot money flow through MastiPop by Zelle, cake resale with Class B bakers, and the Class A direct-payment model | before the first real booking | [build as decided; confirm before slice 8 goes live] |
| R7 | Waitlist launch details: (a) include a short founder note on the page? (b) MastiPop's Instagram handle for the footer? (c) approve the draft privacy page at `/privacy`? (d) ~~contact email~~ decided Nov 10: mastipopadmin@gmail.com | 1 (launch) | [(a) left out; (b) no Instagram link; (c) draft live, marked as a draft] |
| R8 | Branded HTML confirmation emails (logo, simple visual layout) for parents and vendors: the founder is drafting both templates; until then the plain-text emails stay | 2 | [plain text, sent from hello@mastipop.com, reply-to mastipopadmin@gmail.com] |
| R9 | Sharing the plan with the co-decider (step 12): MastiPop can't WhatsApp someone who hasn't opted in, and WhatsApp sending arrives in slice 4. Should the host share a view-only link from their own phone (like invites), or should MastiPop message the co-decider once they opt in? | 7 | [number saved only; host gets a share link with the package in slice 7] |
| R6 | Curated venue list: about 30 South Bay venues with booking steps or phone numbers. Who builds it, and by when? | 6 | [founder builds it; seed data uses 5 sample venues] |
| R10 | ~~Vendor launch area ZIP list~~ Decided Nov 20: the whole Bay Area (ZIP prefixes 940, 941, 943 to 951, 954). Pros elsewhere are saved and waitlisted. |
| R11 | The one onboarding reminder goes by SMS (or email when only email is confirmed) because WhatsApp sending arrives in slice 4. OK, and should it move to WhatsApp then? | 2, 4 | [SMS now, WhatsApp from slice 4] |
| R12 | ~~Timers in production~~ **Decided Dec 2:** pg_cron + `pg_net` POST `/api/jobs/run` with `CRON_SECRET` (Vault holds the URL and secret). See decisions | 2 (reminder), 4 | done |
| R13 | Workshops pricing: the Pro price (was "$24 a month when you're busy"), who pays card fees on seats (teacher, family booking fee, or MastiPop's cut), and whether MastiPop takes a share of seat sales. The page says only "Free to start" until decided | workshops | [founder deciding] |
