# 10 · Quotes first: listen, ask the pros, then show the package

> Status: DRAFT, Dec 13, 2026, from the founder's first hand-run host chat. **Founder: review the defaults marked [proposed] and open question R18.** Where this doc and flows 02, 03 and 07 differ, this doc wins for photo-based categories (decor and cake). Activities are not covered yet (the founder will come back to them).

**Goal:** Do what the founder does by hand. Mia finds out exactly what the family wants and how much each part matters. She doesn't show options during the chat. Instead she takes the family's pictures to real pros, gets their honest answers and prices, picks what best fits the thing the family cares about most, and comes back within 48 hours with a package that plainly fits.

## Part 1 · Intake changes (host chat, flow 02)

New and changed steps. The step order is still decided by code (`nextStep(brief)`); one question at a time; "Not sure yet" is always allowed.

| # | Field(s) | Mia asks (sample) | Widget |
|---|---|---|---|
| 6 | category_prefs.mode, wish, rating | Changed. "Some families already have a few things sorted. For each of these, should we take care of it, or do you have it covered?" Per category: **MastiPop please** · **Already sorted** · **Don't need**. Then for each "MastiPop please": "How important is it to you?" (1–5). Must have / Nice to have still follow from the rating (4–5 must, 1–3 nice) [proposed] | category list + rating |
| 6e | inspiration_photos (decor, cake) | New, once per photo-based category marked MastiPop please. "Do you have any pictures in mind for the decor? Screenshots from Instagram or Pinterest are perfect." Up to 6 per category, each with an optional "What do you love about it?" note. **No pictures yet** → the old step 9 grid of real pro photos, or "Surprise me" | upload + note |
| 6f | category_prefs.design_fidelity | New, only if pictures were added. "Would you like it just like the picture, or are you open to our pro doing something that could look even better?" **Just like the picture** (exact) · **Close is fine** (close) · **Open to better ideas** (open) | chips |
| 6g | category_prefs.existing_quote | New. "Have you already got any quotes, say from a decorator or baker? It helps me know what you've seen." **Yes** → per category: amount (optional), what it includes (text), screenshot (optional). **No** → move on | chips + small form |
| 7 | budget_cents?, budget_firm | Changed. "Do you have a budget in mind for all this?" **I have a firm number** → "What's the number?" (required) and optionally per category · **I'm flexible** → no number asked; one optional line "If you have a rough number, it helps, but no pressure" with Skip · **Not sure yet**. The price-list builder and options from `get_budget_options` are no longer shown in the chat; Mia can still answer "what does decor usually cost?" with `get_package_estimate` [proposed] | chips + amount |
| 7b | top_priority, second_priority? | New. "Last one on this: what matters most to you for the party?" **Best price** · **Top quality** · **Looking like my pictures** · **A wow moment**. One required, an optional second | chips |
| 12b | host_phone, sms_opt_in | New, optional. "Want a text when your package is ready?" Mobile number (+1 default), with consent copy: "Only about your party. Reply STOP any time." | phone + checkbox |
| 13 | confirm | Changed end. Same summary card (now also lists what's already sorted, pictures, firm or flexible budget, what matters most). Then **no options or prices are shown.** Mia: "Thank you, I have everything I need. I'll share your pictures with our pros, check what they can do and what it costs, and come back with your package within 48 hours. I'll email you{ and text you} as soon as it's ready." The email gate (flow 06) stays | summary card |

Rules for Mia in these steps:
- Mia never shows a pro, a price or a design during intake. The only numbers she says come from tools.
- Existing quotes and the budget are **never** shown to pros (hard rule 5). They are only for code and the founder when comparing.
- If the host says flexible, Mia doesn't ask for a number again later.
- Mia's tone in these steps follows the founder's own chat (examples to be added from the founder's screenshots to `docs/mia-voice-examples.md` and the eval set).

## Part 2 · The quote round (pros, before the package)

**When:** the host confirms the summary → booking goes to `PACKAGE_REVIEW` (already built, Dec 10) and, for each photo-based category marked MastiPop please, the orchestrator sends **quote requests**. Categories without host pictures are priced from rate cards as today.

**Who:** up to `quotes.pros_per_category` (3) eligible pros per category, chosen by business-rules §1.4 rule 5 (fit, style tags, level, rotation) and rule 8 (eligible and free that day) [proposed]. The founder can add or remove pros from the ask in `/ops`.

**What the pro sees** (app + WhatsApp alert, flow 06 deep link):
- Date, time of day, city (no address), occasion, kids and ages, theme, colours.
- The host's pictures with the host's notes word for word, and the host's design choice as plain words ("They'd like it just like the picture" · "Close is fine" · "Open to your ideas").
- For **decor**, two sizes to quote: **Backdrop only** and **Backdrop + welcome board + small arch**. For **cake**: the size from the headcount, flavour and diet needs.
- Never: the host's budget, existing quotes, name or contact.

**What the pro answers, per picture** (by tap, with text where asked):
1. **Can you make it?** Yes, as it is · Yes, with changes · Not this one.
2. With changes → **What would change, and how?** (required text, plus chips such as colours, flowers, balloon count, size, materials).
3. **How close will it look?** Almost the same (95% or more) · Close, a few changes · A different look.
4. **Price** for each size they can do.
5. **Are you free that day?** Yes · No.
Mia (vendor role) only records these through `record_quote`. She never bargains, never suggests a price, never promises the job. A typed answer is turned into a draft the pro confirms by tap.

**Timing:** pros have `quotes.reply_hours` (12 daytime hours) to answer, with a reminder at half way; no answer → `EXPIRED`, and the next eligible pro is asked if there's time [proposed]. A quote is not a hold. Quotes are valid until the package's `prices_valid_until`.

**Price guard:** a quote for a recreated design must be ≤ the pro's public price for the nearest package of the same size on their rate card; a quote above it needs the founder to approve in `/ops` before it can be shown, and the host still only ever sees the pro's own quote with no MastiPop fee (hard rule 11; see R18).

## Part 3 · Choosing, by what matters most

Code compares the answered quotes per category (Mia may summarise, never decide):
- **Best price** → cheapest quote that is at least "Close" and fits a firm budget.
- **Top quality** → highest founder level (Premium › Standard › Budget › Trial), then closeness, then price.
- **Looking like my pictures** → "Almost the same" first, then "Close", then price. With design_fidelity = exact, "A different look" is never picked.
- **A wow moment** → founder level and style tags first; the founder's own pick wins in review.
- Second priority breaks ties; then §1.4 rule 5 as today.
- A firm budget is never exceeded; with flexible, the pick may go over the host's rough number, and the package says by how much.

The founder sees every quote side by side in the booking review (`/ops`, Dec 10 screen): pro, level, each picture's answer, changes, closeness, prices, Mia's pick and the reason. The founder approves or swaps as today. The 48-hour promise and the 8-hour / 4-hour reminders stay as built.

## Part 4 · What the host gets

- **Package ready** message by email (built), by text once texting is live, and by WhatsApp later; the package link also shows a "Your package is ready" card when they come back to the site.
- **Decor** shows two choices side by side, each with the pro's real photos and, where the pro said "with changes", the pro's words in plain language ("Our pro will use pastel balloons instead of the gold ones in your picture"):
  - **Backdrop only** · $X
  - **Backdrop + welcome board + small arch** · $Y, marked "Our pick" with one soft line: "The welcome board makes the first photo at the door." Nothing is preselected [proposed]; no countdowns or pressure words.
- **Cake** shows the baker's answer the same way.
- **Photography** appears as an add-on on every package where a photographer is eligible, switched off, unless the host chose Don't need: "Your decor and setup will look beautiful. They deserve to be captured well." (Copy to confirm with the founder.)
- The design agreed in the quote is carried to the job offer after Hold my date, so the photo check (flow 07) starts as CLEAR (as is) or AGREED (with changes, since the host saw and picked it).

## Acceptance criteria
- Given a photo-based category marked MastiPop please, then Mia asks for pictures and, if any were added, whether the design should be exact, close or open.
- Given "Already sorted", then that category is never quoted or put in the package, and the summary lists it as already sorted.
- Given "I'm flexible", then no budget number is required, and Mia doesn't ask for it again.
- Given "I have a firm number", then the number is required before moving on.
- Given intake confirmed, then the host sees no prices or pros, sees the 48-hour promise, and quote requests go out for each photo-based category with host pictures.
- Given a quote request, then the pro sees the pictures, notes and design choice, and never the budget, existing quotes or host contact (API test on the vendor view).
- Given "Yes, with changes" with no text, then Send is disabled and the API rejects it.
- Given a quote above the pro's nearest public price, then it can't reach the host until the founder approves it.
- Given answered quotes and a top priority, then code's pick follows Part 3 (table-driven tests, one row per priority).
- Given design_fidelity = exact, then a "different look" quote is never Mia's pick.
- Given a package with decor quotes for both sizes, then both are shown with their prices, the fuller one is marked "Our pick", and neither is preselected.
- Given an eligible photographer and photography not marked Don't need, then a Photography add-on is shown switched off.
- Given the founder approves the package, then the host gets the package-ready email (and a text if they opted in and texting is live).

## Events
`intake_step {6e|6f|6g|7b|12b}`, `inspiration_upload {category, count}`, `quote_request_sent {category, pros}`, `quote_answered {category, answer, closeness}`, `quote_expired`, `quote_pick {priority}`, `decor_size_pick {backdrop|backdrop_plus}`, `photography_addon_toggle`.
