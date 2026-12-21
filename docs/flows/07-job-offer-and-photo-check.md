# 07 · Job offer and photo check

> Status: DRAFT from the vendor prototype (v11) and the Nov 2 decision on inspiration photos. Rules: `business-rules.md` §4, §6.

**Goal:** A vendor gets a fixed-price job with everything they need to decide (brief, photos, theme, host notes), and answers by tap. A photo uploaded by the host is never a straight yes or no: the vendor says what can and can't be done, and Mia agrees a version with the host.

> **Dec 13:** for decor and cake, [flow 10 · Quotes first](10-quotes-first.md) changes when pros first see the pictures: a quote round before the package, so the photo check after Hold usually starts as CLEAR or AGREED. Flow 10 wins where they differ.

## Sourcing (orchestrator)
- After founder approval: per category, ask the top-ranked eligible vendor. Categories run in parallel.
- Reply window: 4 daytime hours, with a reminder at the halfway point. No reply or Not available → next vendor, up to 3.
- WhatsApp `job_offer` alert links into the app (deep link, flow 06).

## Offer screen
- Date, time, area ("exact address after you confirm"), occasion, guests (kids and ages), what was booked.
- Your rate card · MastiPop commission (10%) · **You receive** (from code), with "MastiPop sets the price to the family" (principal model; the family's price is never shown), and "20% of your price within 24 hours of booking, 70% after your setup photo".
- **What the host wants:** photos labelled *Picked from your work* or *Uploaded by host*, theme, colours, and the host's note word for word.
- **Photo check card** (only when an uploaded photo exists): "The photo on the right was uploaded by the host. Can you make it?"
  - **Yes, as it is** → photo check CLEAR.
  - **Yes, with a few changes** → sheet "What would you change?" with quick chips and free text. Comments are required.
  - **Not this design** → sheet "What makes it hard?", with: "I won't turn the job down. I'll find a version the host is happy with."
- Footer: **Accept · receive $X** (disabled until the photo check is CLEAR or AGREED, with a hint why), Not available, Price too low.

## The photo-check round trip
1. Vendor's comments saved → photo check AWAITING_HOST; vendor request PHOTO_CHECK. The vendor sees: "Thanks, I've noted exactly that. I'll show the host a version with your changes and come back here. The job stays held for you."
2. Host side (in the host website and by email or WhatsApp): Mia explains in plain words what the vendor said, and shows **either** an edited illustration based on the comments (labelled as an illustration) **or** the vendor's own closest portfolio photo. Buttons: "This works" · "Let me explain more".
3. "This works" → AGREED. The vendor sees the original next to the agreed version, plus the list of agreed points, and Accept unlocks.
4. "Let me explain more" → the host's words go back to the vendor (AWAITING_VENDOR) for another round. After 2 rounds, or 24 h with no answer, the founder is alerted.
5. Agreed points and the final image are copied into `jobs.brief_snapshot` and shown on the booked job (flow 08).

## Price too low
Next vendor asked straight away. The first vendor keeps "I'll accept at $X" until last call (next day 10:00), if the job is still open. Two such taps for one kind of job → founder flag.

## Acceptance criteria
- Given an offer with a host-uploaded photo, then Accept is disabled until the photo check is CLEAR or AGREED, and the API rejects an accept attempt too.
- Given "with changes" with no chips and no text, then Send is disabled.
- Given vendor comments, then the text shown to the host keeps every comment's meaning (eval PC-FAITH), and no promise beyond the comments is made.
- Given a photo check waiting on the host, then the orchestrator doesn't ask the next vendor, and the reply window is paused.
- Given only picked photos tagged to this vendor, then there's no photo-check card.
- Given an edited illustration, then it's labelled "Illustration based on your vendor's notes" wherever it's shown.
- Given Price too low and then "I'll accept at $X" before last call while the job is open, then the vendor gets the hold and the other vendor's ask is released.
- Given the job filled, then a late accept gets the "just been taken" reply, and no hold is made.

## Events
`offer_view`, `photo_check_answer {as_is|with_changes|not_this}`, `photo_check_host_view`, `photo_check_agreed {rounds}`, `offer_accept`, `offer_decline`, `offer_price_low`, `late_accept {result}`.
