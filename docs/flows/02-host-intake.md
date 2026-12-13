# 02 · Host intake chat

> Status: rewritten Nov 10, 2026 from the founder's intake order (venue first, listen before suggesting, budget after priorities). The host prototype (`docs/prototypes/host-app/Main.dc.html`) was updated to this order on Nov 10; this doc still wins where they differ.

**Goal:** In about 5–8 minutes the host tells Mia about the party in their own words and ends with a confirmed brief that Mia clearly understood: must-haves, nice-to-haves, no-gos, firm limits. The package built from it should make the host think "this is a great deal, I can't miss it", not "I'll find these vendors myself for less". No account needed to start; a verified email is asked just before the package is shown (step 13).

> **Dec 13 (draft):** for decor and cake, [flow 10 · Quotes first](10-quotes-first.md) changes steps 6, 7, 9 and 13: what is already sorted, the family's own pictures, exact or flexible design, existing quotes, firm or flexible budget, what matters most, and no package shown at the end of the chat. Flow 10 wins where they differ.

## Principles
- Mia leads with one question at a time. Chips for quick answers, and a free-text box always open.
- **Mia listens first.** If the host already has ideas, Mia builds around them. She suggests only when the host asks or has nothing in mind.
- Mia skips anything already answered ("Myra's 5th, jungle theme, Dec 5" fills 4 fields at once).
- Each answer is saved through `save_answer(field, value)`, schema-checked. The booking record is the truth; the chat is the log.
- Any question can be answered "not sure yet". Mia moves on and comes back at the summary.
- Every price or range Mia says comes from a tool result (`get_budget_options`, `get_package_estimate`).
- Home is led by Mia: her card says what's next, with a reply box.

## Step order (code decides the next step with `nextStep(brief)`)
| # | Field(s) | Mia asks (sample) | Widget |
|---|---|---|---|
| 1 | venue_status | "Is your venue booked?" | chips: Yes · Not yet |
| 1a | venue (booked) | "Lovely. Where is it?" then indoor/outdoor, outside-vendor rules, power, parking | address card |
| 1b | zip, occasion, date, time_of_day, venue_prefs (not booked) | "Let's find you a few options. What's your ZIP, what are we celebrating, and when?" then "Morning, afternoon or evening?" then indoor/outdoor, rough headcount, venue budget | chips + date picker + "I'm flexible" range |
| 1c | venue options | Mia searches the web (updated Nov 12) for places that suit the occasion near the ZIP: for birthdays, park picnic areas, clubhouses that allow outside guests, rental rooms and play spaces; for baby showers, event rooms, banquet halls, restaurant private dining or party halls and covered pavilions (no kids' play venues). Code drops venues that don't match the indoor/outdoor choice ("both" always fits; an indoor backup is kept for rainy-season outdoor dates). Mia and shows 3–5 options, each with its phone number or booking link and a **source link** to the page it came from, plus "Check details with the venue." "Pick the one you'd go for if it's free, and I'll plan around it. Come back and confirm once it's booked." | venue cards: "I booked this" · "I'm leaning towards this" · source link |
| 1d | tentative venue | "While you decide, pick the one you picture celebrating at, so I can start imagining the party." | venue cards |
| 2 | occasion, date, time_of_day (if 1a) | "What are we celebrating, and when?" then "Morning, afternoon or evening?" | chips + date picker |
| 2b | early save (optional, once) | Once occasion and date are known and no email is on file: "Want me to email you a link so you can pick this up later?" Email only, no code (flow 06) | chips: Email me · Skip |
| 3 | kids, adults | "Roughly how many kids and adults?" then: "Once your package is final, I'll make a theme invite you can send to your guests, so you know exactly who's coming and I'll note any allergies for your food planning." | two counters |
| 4 | theme | "Do you have a theme in mind, or would you like ideas?" | chips: I have one · Give me ideas |
| 4a | theme ideas | child's name and age, gender (optional: Boy · Girl · Skip), what they love → up to 5 themes from `suggest_themes`, one marked "My pick for {child}" | theme cards |
| 5 | ideas, loves | Age 3+: "What's {child} into right now?" Age 1–2 or baby shower: "What are you in the mood for? Tell me anything you already have in mind." If the host has ideas, Mia repeats them back and builds around them; if not, she suggests. | text |
| 6 | priorities | Per category: Must have · Nice to have · Don't want · Don't mind, plus a 1–5 rating for included ones, and "anything you definitely don't want?" | priority widget |
| 6b | cake (only if cake is a must-have or nice-to-have; added Nov 12) | "Let's talk cake. A theme cake, a simple cake, cupcakes, or are you getting your own?" then flavours (chocolate, vanilla, fruit, other) and diet needs (eggless, nut-free, gluten-free, Jain, vegan, less sugar). Size comes from the headcount in code | chips |
| 6c | activities, ranked (only if activities are a must-have or nice-to-have; added Nov 12) | "Here are a few activity ideas. Tap them in the order you like best, so I can line up your first choice and have a backup." 3 from `config/activities.json` for the age: the first tied to the theme or what the child loves, two popular general ones; plus at most one creative idea of Mia's own, labelled "Mia's idea". Copy makes clear one activity is booked: "We'll find a vendor who's free and can do your 1st choice, and if not, we'll go to the next." The parent taps cards in order of preference (at least one, up to all of them). Their own ideas (up to 2) join the ranking and must stay ranked before Continue. A ranked Mia or parent idea creates an ops note to find a vendor | activity cards with rank |
| 6a | return gifts | "Return gifts: theme-based, something generic, or will you buy them?" Theme-based or generic is a choice, then the per-gift amount (optional), then Continue; "I'll buy them" moves on at once. Slice 7 adds 3 per-gift ranges from code | chips + amount |
| 6d | makeup and hair (Dec 7) | "Would you or anyone else like party makeup or hair done? It's done at the pro's place in their city, before the party." (baby shower: "the mom-to-be"). **Yes, please** opens Makeup · Hair, who it's for (Mom · Family · Guests) and how many people (1–15); **No, thanks**; Not sure yet. Saved as `glam`. Adds a Makeup and/or Hair line to the package (city shown; address after booking) |
| 7 | budget | "For a party with everything you picked, packages usually come to $X–$Y." 3–4 options from `get_budget_options` (e.g. essentials · your full list · full list with upgrades). Instead of "I have my own number", the chip **Customise to fit my budget** opens a builder: each category from the priorities with Simple · Standard · Premium (plus Skip for anything not a must-have), an optional "Your budget" field, and a live "Usually $X–$Y" total from price lists that says whether it fits. "Use this plan" saves those levels and the budget. Then "Is that number firm, or flexible if something is worth it?" and the same question per must-have category | option cards + budget builder + Firm · Flexible |
| 8 | kids' ages | "What ages are the kids?" | chips by range |
| 9 | vision | pick inspiration photos from real vendor portfolios, filtered by budget, venue and theme; optional single upload | photo grid + upload |
| 10 | memory | "What should the kids remember?" | text |
| 11 | details | cultural elements, cake allergens, caterer time, other no-gos | text + chips |
| 12 | people | other decision-maker and their WhatsApp (optional, with country code: US/Canada +1, India +91, or other; stored as +E.164). Copy: "We only save it for now. MastiPop won't message them unless they say yes." How the plan reaches them is open question R9 | form |
| 13 | confirm | summary card with must-haves, nice-to-haves, no-gos and firm limits listed back → "I'll create a draft package you can customise further." → "Confirm and see my package" → if no verified email: "Where should I send your package so you don't lose it?" → email → 6-digit code → package (flow 06) | summary card + email + code |

## Acceptance criteria
- Given a new host, then the first question is whether the venue is booked.
- Given "Not yet", then ZIP, occasion, date and time of day are asked; Mia shows 3–5 venues found by web search, each with a phone number or booking link and a source link from that search (code drops any option whose source isn't in the search results); an outdoor date from Nov to Mar adds a covered or indoor backup suggestion; found venues are saved to `venues` (source `web`) for the founder to review.
- Given the host picks "I'm leaning towards this", then `venue_status = tentative`, `venue_id` is set, and intake continues; the booking never waits in a separate venue state.
- Given a host types "Myra turns 5 on Dec 5, she loves jungle animals", then occasion, child name, age, date and loves are saved, and Mia's next question is the next missing field in the order above.
- Given the host says what they already want, then Mia repeats it back and doesn't propose a different theme or idea unless asked.
- Given the host asks for theme ideas, then at most 5 themes are shown and exactly one is marked as Mia's pick; gender is optional and never required.
- Given a 1st or 2nd birthday or a baby shower, then step 5 asks the parents, not about the child's interests.
- Given priorities are not yet set, then Mia doesn't ask the budget question.
- Given cake is a must-have or nice-to-have, then the cake step comes right after priorities; otherwise it's skipped.
- Given activities are a must-have or nice-to-have, then 3 activities from the list are shown (the first tied to the theme when one fits), plus at most one labelled "Mia's idea"; the parent ranks 1 to 3 of them and can add their own; a ranked Mia or parent idea creates an ops note.
- Mia's idea never contains a price, number, duration or vendor promise, and never repeats a list item (code checks it; if the check or the model fails, the step shows the list alone).
- Mia never addresses the parent by the child's name.
- "Not sure yet" skips only the question on screen; code refuses a skip for any question the parent hasn't been asked, and Mia always asks the next step that code returns, so her words match the buttons.
- Given the host taps "Customise to fit my budget", then the builder opens once (no repeated chip), must-haves can't be skipped, the total updates on every tap, and "Use this plan" moves on to firm/flexible.
- Given step 7, then every amount Mia shows comes from `get_budget_options`, and the copy never says "families spent" until the basis is past parties (`business-rules.md` §1.5).
- Given "what can $1,500 get me?" at any step, then Mia answers using `get_package_estimate`, not her own numbers, and returns to the current step.
- Given a date under 14 days away, then Mia says MastiPop needs 14 days' notice and offers to keep the plan for a later date.
- Given the host uploads a photo, then it's saved as `inspiration_photos.source = uploaded` and flagged for the vendor photo check (flow 07).
- Given a host with no verified email taps "Confirm and see my package", then the email and code are asked before the package is shown, and the brief so far is kept if they leave at that screen.
- Given the host closes the tab mid-intake, when they return on the same device, then the chat resumes at the next missing field.
- Mia never states a price that isn't from a tool, a vendor name or a confirmed date in intake.
- The summary lists every field, including must-haves, nice-to-haves, no-gos and firm limits, with an edit link for each; Confirm moves INTAKE → PACKAGE_SHOWN.

## Edge cases
- Off-topic or abusive text: one polite redirect, then a link to contact the team.
- A host writing in Hinglish: Mia understands it and replies in English (alpha).
- Twins, or two kids' joint party: allow two names in `child`.
- The search finds fewer than 3 suitable venues: Mia shows what she found, says so, and calls `escalate_to_ops`; she never suggests a venue that isn't backed by a search result.
- Venue still tentative 48 h after intake: one nudge with the shortlist, then weekly until booked.

## Events
`intake_start`, `intake_step {n}`, `intake_skip {field}`, `venue_help_shown`, `venue_tentative`, `venue_booked`, `theme_ideas_shown`, `activity_ideas_shown {count}`, `budget_options_shown {picked}`, `photo_upload`, `intake_complete`, `intake_early_save {offered|accepted|skipped}`, `package_gate_shown`, `package_gate_verified`, `package_gate_abandoned`.
