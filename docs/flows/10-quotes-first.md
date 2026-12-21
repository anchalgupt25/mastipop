# 10 · Quotes first: listen, ask the pros, then show the package

> Status: decided Dec 14, 2026 (the founder accepted every proposed default; see decisions.md), from the founder's first hand-run host chat. **Updated Dec 14 for the principal model** (business-rules §1.0): MastiPop sets the family's price; Mia gives a rough estimate before the pros are asked; every eligible pro under the agreed price is asked, with a 2-hour reply; the family never hears a pro's name, details or price. Parts 1–3 as built in slices 12a–c change where marked **(principal)**. Where this doc and flows 02, 03 and 07 differ, this doc wins for photo-based categories (decor and cake). Activities are not covered yet (the founder will come back to them).

**Goal:** Do what the founder does by hand. Mia finds out exactly what the family wants and how much each part matters. She doesn't show options during the chat. Instead she takes the family's pictures to real pros, gets their honest answers and prices, picks what best fits the thing the family cares about most, and comes back within 48 hours with a package that plainly fits.

## Part 1 · Intake changes (host chat, flow 02)

New and changed steps. The step order is still decided by code (`nextStep(brief)`); one question at a time; "Not sure yet" is always allowed.

| # | Field(s) | Mia asks (sample) | Widget |
|---|---|---|---|
| 6 | category_prefs.mode, wish, rating | Changed. "Some families already have a few things sorted. For each of these, should we take care of it, or do you have it covered?" Per category: **MastiPop please** · **Already sorted** · **Don't need**. Then for each "MastiPop please": "How important is it to you?" (1–5). Must have / Nice to have still follow from the rating (4–5 must, 1–3 nice) | category list + rating |
| 6e | inspiration_photos (decor, cake) | New, once per photo-based category marked MastiPop please. "Do you have any pictures in mind for the decor? Screenshots from Instagram or Pinterest are perfect." Up to 6 per category, each with an optional "What do you love about it?" note. **No pictures yet** → the old step 9 grid of real pro photos, or "Surprise me" | upload + note |
| 6f | category_prefs.design_fidelity | New, only if pictures were added. **(principal)** "Would you like it just as it is in the picture, or are you OK with small changes if they look good in the design?" **Just as it is** (exact) · **Small changes are OK** (close). (The third choice, "Open to better ideas", is retired; saved answers of `open` read as `close`) | chips |
| 6h | estimate_ok, agreed_cents (per photo-based area with pictures) | **New (principal).** Mia, with numbers from the `get_design_estimate` tool only (business-rules §1.4 rule 16): "A design like this usually costs about $X for the backdrop, welcome board and small arch. Does that feel OK?" **Seems OK** → agreed price = $X. **Feels high** → "No problem. Many families go for about $Y. Or tell me a number that feels right." Chips **$Y is fine** · a number field. Mia never names a pro, a pro's price or how many pros there are | chips + amount |
| 6g | category_prefs.existing_quote | New. "Have you already got any quotes, say from a decorator or baker? It helps me know what you've seen." **Yes** → per category: amount (optional), what it includes (text), screenshot (optional). **No** → move on | chips + small form |
| 7 | budget_cents?, budget_firm | Changed. "Do you have a budget in mind for all this?" **I have a firm number** → "What's the number?" (required) and optionally per category · **I'm flexible** → no number asked; one optional line "If you have a rough number, it helps, but no pressure" with Skip · **Not sure yet**. The price-list builder and options from `get_budget_options` are no longer shown in the chat; Mia can still answer "what does decor usually cost?" with `get_package_estimate` | chips + amount |
| 7b | top_priority, second_priority? | New. "Last one on this: what matters most to you for the party?" **Best price** · **Top quality** · **Looking like my pictures** · **A wow moment**. One required, an optional second | chips |
| 12b | host_phone, sms_opt_in | New, optional. "Want a text when your package is ready?" Mobile number (+1 default), with consent copy: "Only about your party. Reply STOP any time." | phone + checkbox |
| 13 | confirm | Changed end. Same summary card (now also lists what's already sorted, pictures, just as it is or small changes, the agreed price per area, firm or flexible budget, what matters most). Then **no options, pros or prices are shown.** **(principal)** Mia: "Thank you, I have everything I need. I'll check with our pros on your date: who's free, and whether they can make it just as it is or with small changes. When I come back to you within 48 hours, I'll share past work from the pros who are free and keen, so you can feel good and excited about it. I'll work with them on everything you need and come back to you with any questions. I'll email you{ and text you} as soon as it's ready." The email gate (flow 06) stays | summary card |

Rules for Mia in these steps:
- Mia never shows or says a pro's name, details or price, during intake or after (principal model; hard rule 5). The only numbers she says are the estimate from `get_design_estimate` and other tool results; she never says it's a pro's price.
- If the family asks whether they pay the pros' own prices or whether there's a markup: "You pay one price to MastiPop for the whole party. We book and manage every pro for you, and nothing is added at checkout." She never says there are no fees.
- Existing quotes and the budget are **never** shown to pros (hard rule 5). They are only for code and the founder when comparing.
- If the host says flexible, Mia doesn't ask for a number again later.
- Mia's tone in these steps follows the founder's own chat (examples to be added from the founder's screenshots to `docs/mia-voice-examples.md` and the eval set).

## Part 2 · The quote round (pros, before the package)

> **Fixed-price ask (founder, 2026-12-20).** This replaces "What the pro answers" below; the rest of Part 2 stands.
>
> 1. **The price comes from the pro's sign-up list.** For each pro asked, Mia (task `quote.match`) looks at the family's pictures and notes and picks the closest setup on that pro's price list for each size (decor: backdrop and cake stand · the full set; cake: the cake). Mia only names a setup; code reads its price for this party and checks it belongs to that pro. No match for a size → that size isn't offered by that pro. No match at all → the pro isn't asked. The founder sees which setup each price came from.
> 2. **The ask:** "New decor job for $550 on Sat, Jan 9, afternoon, in Fremont. Are you available?" with the pictures, the family's notes and their design choice. Decor shows the full set price first and the smaller size after it ("or $300 if the family keeps it to the backdrop and cake stand"), and what the pro receives after MastiPop's commission. Buttons: **Yes, I'm available** · **I'm not free that day** · Not for me.
> 3. **Can you recreate it?** per picture: **Yes, as it is** · **Similar, with some changes** · **No**. "Similar" asks "What would you change?" (text).
> 4. **Small or large.** Mia (task `quote.changes`) reads the pro's changes against the family's picture notes and design choice and sorts them: **small** (colours, balloon count, a prop swapped, the family would hardly notice) or **large** (a different layout, theme or main piece). Mia also writes the changes in plain words for the family. Large → the pro is thanked ("Those changes are bigger than this family is after, so we won't put this one forward this time") and the answer is never shown to the family. Unsure counts as large.
> 5. **Confirm, by tap:** with as-is or small changes: "Do the design, date, time and price work for you? We'll confirm the booking within 48 hours." **Yes, it all works** · **No, it doesn't work**. Only confirmed answers are used. A typed yes never counts.
> 6. **48 hours** (`quotes.pro_hold_hours`). If the family hasn't held their date with this pro 48 hours after the pro confirmed, the pro gets "This one didn't go ahead. You're free that day." If the family holds later, the job offer reaches the pro as usual (flow 06) and they accept by tap.
> 7. **Who's asked:** at least `quotes.min_pros_per_category` (3) in that space when 3 are eligible, up to `max_pros_per_category`; fewer than 3 → the founder gets an email to find more by hand.
> 8. **Picture of the changes** (later, decisions 2026-12-20): if the family asks how it will look with the changes, Mia will make an illustration, always labelled "Illustration, not the final decor" (hard rule 10). Not built yet; until then Mia describes the changes in words.

**When:** the host confirms the summary → booking goes to `PACKAGE_REVIEW` (already built, Dec 10) and, for each photo-based category marked MastiPop please, the orchestrator plans **quote requests**. **(Founder approves the asks, 2026-12-21.)** They wait for the founder as drafts: an email to `OPS_ALERT_EMAILS` at once, reminders at 2 h then every 4 h, and the founder reviews them in `/ops/bookings/:id` (change a price up to the family's agreed price with a reason, remove or add a pro, add a note) and taps **Send**. With no answer in 12 h, Mia sends them as planned (business-rules §1.4 rule 14). Categories without host pictures are priced from rate cards as today.

**Who (principal):** every eligible pro in the category whose public price for that size is within the family's agreed price (business-rules §1.4 rules 8 and 16), up to `quotes.max_pros_per_category` (10), ordered by §1.4 rule 5 (fit, style tags, level, rotation). The founder can add or remove pros from the ask in `/ops`.

**What the pro sees** (app, flow 06 deep link). The job alert, its reminder and the release message go by **WhatsApp or text message, whichever the pro chose at sign-up** (flow 05 step 8, `vendors.contact_channel`), plus email:
- Date, time of day, city (no address), occasion, kids and ages, theme, colours.
- The host's pictures with the host's notes word for word, and the host's design choice as plain words ("They'd like it just like the picture" · "Close is fine" · "Open to your ideas").
- For **decor**, two sizes to quote: **Backdrop and cake stand** and **Backdrop, cake stand, welcome board and small arch** (the full set). For **cake**: the size from the headcount, flavour and diet needs.
- Never: the host's budget, existing quotes, name or contact.

**What the pro answers, per picture** (by tap, with text where asked). **(principal)** The ask is short, the three things the founder asks by hand:
1. **Can you make it?** Yes, the same or very close · Yes, similar with small changes · No, I can't.
2. Yes → **Any changes the family should know about upfront?** (required text with "similar with small changes"; optional with "the same").
3. **Your price** for each size they can do (their price to MastiPop; they're reminded MastiPop sets the price to the family and they receive their price minus the commission).
4. **Are you free that day?** is the "I'm free that day, send" button, or **Not free that day**.
"How close will it look?" is set from answer 1 (same → almost the same; similar → close), so Part 3 still works.
Mia (vendor role) only records these through `record_quote`. She never bargains, never suggests a price, never promises the job. A typed answer is turned into a draft the pro confirms by tap.

**Timing (principal):** the ask says "Please reply within 2 hours." Pros have `quotes.reply_daytime_minutes` (120) to answer; Mia follows up once at 2 daytime hours if they haven't (`reminder_daytime_minutes` 120), and the request closes at `expire_daytime_minutes` (240). Since every eligible pro is asked at once, nobody new is asked after a pass or no answer unless fewer than 2 answers came in. A quote is not a hold. Quotes are valid until the package's `prices_valid_until`.

**Price guard:** a quote for a recreated design must be ≤ the pro's public price for the nearest package of the same size on their rate card; a quote above it needs the founder to approve in `/ops` before it can be used. A quote above the family's agreed price is never picked.

## Part 3 · Choosing, by what matters most

**(fixed-price ask, 2026-12-20)** Only confirmed answers count. First **as it is**, then **small changes**; large changes are never picked. Within each group, the family's priorities below decide, then the lower price.

Code compares the answered quotes per category (Mia may summarise, never decide):
- **Best price** → cheapest quote that is at least "Close" and fits a firm budget.
- **Top quality** → highest founder level (Premium › Standard › Budget › Trial), then closeness, then price.
- **Looking like my pictures** → "Almost the same" first, then "Close", then price. With design_fidelity = exact, "A different look" is never picked.
- **A wow moment** → founder level and style tags first; the founder's own pick wins in review.
- Second priority breaks ties. **(principal)** Then, among quotes that do the same job for the family (same answer, same closeness, level within one step), the **lower quote** wins: same price to the family, higher margin for MastiPop (business-rules §1.4 rule 18). Then §1.4 rule 5 as today.
- **Price to the family (principal):** the agreed price from step 6h, never below the picked pro's quote (§1.4 rule 17).
- A firm budget is never exceeded; with flexible, the pick may go over the host's rough number, and the package says by how much.

The founder sees every quote side by side in the booking review (`/ops`, Dec 10 screen): pro, level, each picture's answer, changes, closeness, prices, Mia's pick and the reason, and **(principal)** per quote: the family's price, the pro's payout and MastiPop's margin in dollars and %. The founder approves or swaps as today. The 48-hour promise and the 8-hour / 4-hour reminders stay as built.

## Part 4 · What the host gets

- **Package ready** message by email (built), by text once texting is live, and by WhatsApp later; the package link also shows a "Your package is ready" card when they come back to the site.
- **(principal)** No pro's name, details or price anywhere; prices are MastiPop's. **Past work:** each picked line shows up to 6 of that pro's approved portfolio photos, with no name ("Past work by your decorator"), as promised at step 13.
- **Decor** (founder, Dec 15): the **full set** (backdrop, cake stand, welcome board and small arch) comes picked, with any small changes in Mia's plain words, never the pro's own (fixed-price ask, 2026-12-20: "Our pro will use pastel balloons instead of gold."). If the family hesitates, a quiet **Feels like a lot?** opens: "You can keep it simpler with just the backdrop and cake stand, and skip the welcome board and arch. That's $D less." with **Keep it simpler · $X**. $D is the difference between the pro's two prices, worked out by code, never a fixed number. Once simpler, **Add the welcome board and arch back · $D more**. A pro who priced one size shows just that size. No countdowns or pressure words.
- **Cake** shows the baker's answer the same way.
- **Photography** appears as an add-on on every package where a photographer is eligible, switched off, unless the host chose Don't need: "Your decor and setup will look beautiful. They deserve to be captured well." 
- The design agreed in the quote is carried to the job offer after Hold my date, so the photo check (flow 07) starts as CLEAR (as is) or AGREED (with changes, since the host saw and picked it).

## Acceptance criteria
**Founder approves the asks (2026-12-21):**
- Given the family confirms with pictures, then Mia's asks are saved as drafts, no pro gets an alert or can open the ask, and every address in `OPS_ALERT_EMAILS` gets one email with what the family wants, each pro with level and price per size, the ask wording and the auto-send time; the child's name isn't in it.
- Given a price change above the family's agreed price, or at $0, then it's refused; given a change from the pro's list price with no reason, then it's refused; with a reason, the ask keeps both prices and the reason, and `ops_audit` logs it.
- Given the founder removes a pro, then that ask is cancelled from DRAFT with the reason; given an eligible pro not yet asked, then the founder can add them at their own list price.
- Given a note, then it's on the ask in the app and in the email, not in the WhatsApp or text alert.
- Given Send, then every draft goes out once with a reply time from now; a second Send, a reminder or the auto-send after it does nothing.
- Given no answer, then reminders go at 2 h, 6 h and 10 h (none in 11:30 pm to 8 am) and Mia sends the asks at 12 h, or at 8 am if 12 h lands in the night, and emails the founder she did; given the party left review first, then nobody is asked.
- Given `quotes.founder_approves_asks` off, then asks go straight out as before.

**Fixed-price ask (2026-12-20):**
- Given a pro asked to quote, then the price they see for each size is the public price of the setup on their own list that Mia matched to the picture, and they can't type a price (API rejects one).
- Given Mia names a setup that isn't that pro's, or names none for every size, then that pro isn't asked.
- Given "I'm not free that day", then the request is declined and the next eligible pro may be asked.
- Given "Similar, with some changes" that Mia sorts as large, then the answer is never used in the package and the pro is thanked; unsure counts as large.
- Given as-is or small changes, then nothing is used until the pro taps **Yes, it all works**; **No, it doesn't work** declines.
- Given a confirmed answer and no hold with that pro 48 hours later, then the pro is told they're free; given the family held with that pro, then no release message.
- Given one confirmed as-is answer and one confirmed small-changes answer that's cheaper, then the as-is one is picked whatever the family's top priority.
- Given small changes picked, then the family sees Mia's plain-words version of the changes, never the pro's own words.
- Given fewer than 3 eligible pros, then all are asked and the founder is emailed.

**Earlier:**
- Given a photo-based category marked MastiPop please, then Mia asks for pictures and, if any were added, whether it should be just as it is or small changes are OK.
- **(principal)** Given pictures for an area, then Mia gives the estimate from `get_design_estimate` (the highest eligible public price for the nearest size, rounded up to $25) and asks if it feels OK; "Feels high" offers the middle price or the family's own number; the result is saved as the agreed price.
- **(principal)** Given an agreed price, then no pro whose public price for that size is above it is asked, and no line in that area is priced above it.
- **(principal)** Given any host-facing screen, message or Mia reply, then it contains no pro name, pro detail or pro price, and never "You pay what pros charge" or "No MastiPop fees" (copy test and eval).
- **(principal)** Given two quotes doing the same job (same answer and closeness, level within one step), then the lower quote is picked and the family's price is the agreed price (worked example: $500 and $550, agreed $600 → the $500 pro, family pays $600, pro is offered $400).
- Given "Already sorted", then that category is never quoted or put in the package, and the summary lists it as already sorted.
- Given "I'm flexible", then no budget number is required, and Mia doesn't ask for it again.
- Given "I have a firm number", then the number is required before moving on.
- Given intake confirmed, then the host sees no prices or pros, sees the 48-hour promise and the past-work promise, and quote requests go out to every eligible pro under the agreed price, asking for a reply within 2 hours, with one follow-up at 2 hours.
- Given a quote request, then the pro sees the pictures, notes and design choice, and never the budget, existing quotes or host contact (API test on the vendor view).
- Given "Yes, with changes" with no text, then Send is disabled and the API rejects it.
- Given a quote above the pro's nearest public price, then it can't reach the host until the founder approves it.
- Given answered quotes and a top priority, then code's pick follows Part 3 (table-driven tests, one row per priority).
- Given design_fidelity = exact, then a "different look" quote is never Mia's pick.
- Given a package with decor quotes for both sizes, then the full set is picked and the date can be held; "Feels like a lot?" offers the backdrop and cake stand for exactly the difference between the two prices, and the family can add the rest back.
- Given an eligible photographer and photography not marked Don't need, then a Photography add-on is shown switched off.
- Given the founder approves the package, then the host gets the package-ready email (and a text if they opted in and texting is live).

## Events
`intake_step {6e|6f|6g|6h|7b|12b}`, `estimate_answer {area, ok|high, own_number}`, `inspiration_upload {category, count}`, `quote_request_sent {category, pros}`, `quote_answered {category, answer, closeness}`, `quote_expired`, `quote_pick {priority}`, `decor_size_pick {backdrop|backdrop_plus}`, `photography_addon_toggle`.
