# 05 · Pro onboarding chat (vendors; people read "MastiPop Pros")

> Status: DRAFT from the vendor prototype (v11, chat-first start) and Vision doc §Vendor onboarding flow. Prototype: MastiPop Vendor Prototype.

**Goal:** A vendor goes from "just opened the link" to a profile ready for approval, in one friendly conversation with Mia. **One question at a time; any one source is enough to move on.**

## Principles
- **The people who book are "clients"** (Nov 20): parties include bridal showers and corporate events, so nothing a pro reads says parents or families.
- **Warm, never transactional (founder, Nov 20).** This is a conversation between Mia and a fellow party person, not a form. MastiPop needs pros more than they need us, so every line should make them glad they're signing up: ask about their work before anything else, respond to the specifics with real appreciation, and never say "required", "mandatory" or "complete this step". Every question can be answered in their own words; chips are shortcuts.
- Never show a list of everything that's needed. Show only the next thing.
- Import before asking: if the vendor shares a link or a file, Mia drafts services, prices and portfolio from it, and the vendor confirms or edits each item.
- Cheap checks first: pre-vetting runs before anything sensitive.
- Resume anywhere: the draft saves after every answer. A vendor who stops gets **one** reminder, about the next missing item only.
- Commitments by tap: "I agree" and "Submit" are buttons.

## Conversation
| # | Mia | Vendor can answer with | Saved to |
|---|---|---|---|
| 0 | "Hi, I'm Mia from MastiPop, and I'm so glad you're here. We plan parties all around the Bay Area, from kids' birthdays to bridal and baby showers and corporate events, and we'd love to have talented pros like you bringing them to life. How long have you been making parties special?" | a tap: Just getting started · 1 to 3 years · 3 to 10 years · More than 10 years. Typing is welcome but never required; a line about their work becomes their story (it starts their bio). | vendors.experience, story, bio |
| 0e | (Dec 8) "Lovely. What's your email? I'll save your progress, so you can finish anytime, on any device." | an email in the form (**Save my progress**) or typed in the chat (saved by code). Format checked; **no code yet**. The same reply whether or not the email is already on a profile; a "Sign in" link is always there. | vendors.contact_email (unconfirmed, not unique), `vonb_email` |
| 0b | "What would make partnering with MastiPop worth it for you? Pick anything that matters, so I know what to look out for." | chips (More bookings · Filling quieter weeks · Bigger, more creative parties · Less back-and-forth with clients · Getting paid on time · Reaching new clients and areas · Steady, reliable income) or their own words. Never promised back to them. | vendors.motivations |
| 1 | "Where does your expertise lie? Pick every area you work in, and next I'd love to hear what you've done in each." Areas Mia heard are pre-ticked; **Continue** is the tap. | areas: Decoration · Activities and games · Photo and video · Cakes and desserts · Return gifts · Rentals · Party makeup · Party hair styling (Dec 7: at their own place; no travel fee step; step 7s asks the parlor address) | `vendor_services` drafts (one per area), flag categories_ok |
| 1b | One area at a time, going deeper. Decoration: "Decoration covers so much, so tell me about your style. Is it mostly balloons, flowers, or a mix? Have you done bigger setups too, like a full venue, a mandap or a stage?" Activities: "Which activities and games have kids loved with you?" | **What you've done** chips (`SPECIALTIES` in `src/vendor/categories.ts`; decoration: balloon garlands, walls, bouquets, flowers, mixed, backdrops, full venue, entrance boards, centrepieces, cake table, mandap and stage, draping and lights, props; activities: slime, crafts, painting, face painting, henna, glitter tattoos, games and hosting, magic, shows, music and dance, balloon twisting, characters), then **Anything you'd love to try?** from the rest, their own words, or **Not sure yet** | vendor_services.specialties, want_to_try |
| 1d | Activities only, right after 1b, one activity at a time (each one they've done, their own words too; not ones they'd only love to try): "For slime making, what's the youngest age it's safe for, and which ages enjoy it most?" With two or more, the first question says why: "An age range for each activity helps us know what's right for a 2-year-old versus a 5-year-old." | **Youngest age it's safe for** chips (Under 1, 1 to 11, 12+), then **Ages who enjoy it most** with From and To steppers (− / +, 44 px); the range starts at the safe age and can't go below it (code checks too). **Save ages**, or **Skip this one for now** (a warm note says they can add it anytime from Activity ages; nothing waits on it) | vendor_services.activity_ages |
| 1t | Activities only, once for the whole area, after 1d: "One practical thing: if the venue doesn't have kids' tables and chairs, can you bring them?" After a Yes: "Does bringing them change your price?" | **Yes** · **No**, then **Same price** · **Costs more**. No means the venue must provide seating. Costs more: every activity price at step 6 also asks **Extra when you bring kids' tables and chairs ($)**, so both prices are kept | vendor_services.venue_needs {kids_seating, seating_costs_more}; vendor_packages.seating_extra_cents |
| 1c | Once: "And which kinds of events have you done? We plan all sorts of parties across the Bay Area, so this helps me bring you the ones you'll enjoy." | Kids' birthdays · Baby showers · Bridal showers · Indian festivals · Pujas and griha pravesh · Mehndi, sangeet and haldi · Weddings · Corporate events · School and community events, or their words | vendors.events_done |
| 2 | "I'd love to see your work. Do you have an Instagram or Facebook page for it? Share the handle or link below." Two boxes (Instagram handle, Facebook page); one is enough, both welcome. Or **I don't have Instagram or Facebook** | handle/link, or a tap | vendor_sources (instagram, facebook) |
| 2w | "Do you have a website too?" Asked whether or not they gave a page. Or **No website** | link, or a tap | vendor_sources (website) |
| 2r | (No page and no website: first "No page online is fine: in a few steps you'll add 3 to 5 photos of parties you've done, so clients can see your work." Photos at step 5 then can't be skipped.) "Have you made a rate card yet? Upload it here, or tell me if your prices are on your website. No rate card? No problem, we'll make one together in a few steps." **Upload my rate card** · **My website has my prices** (only with a website) · **Not yet, let's make one together** (prices are then asked at step 6) | file or tap | vendor_sources (ratecard), onboarding_flags prices_on_website, ratecard_together |
| 2a | (link or file) "Thanks! Give me a few seconds to look." → reading screen → draft profile | review and edit | services, packages, portfolio |
| 2b | (I'll just tell you) "What's your name, and your business name if you have one?" → "Which city do you work from?" | text | vendors |
| 3 | "I found this contact {where}. I'll send a code there to confirm it's you." (or asks for phone/email) | phone or email → code | phone/email verified |
| 3 (pilot) | While `vendor_onboarding.phone_code_at_signup` is false (Twilio can't text until the company is registered): "What's the best mobile number for you?" The number is saved as typed, **not confirmed**, with no text code. A number already on another profile is refused kindly. Then **3e**: "And your email? I'll send a quick code there. It's how you'll sign back in to finish later." (email → code). Both are in stage 1, About you. The founder confirms the number by a call: New pros → **Number confirmed by call**. Until then, messages to the pro go by email only, and they sign in by email | number, then email → code | vendors.phone (phone_verified_at null), email verified |
| 4 | "Here's what I found {from}. Everything is editable, and nothing goes live until you say so." | edit business, display name, area, bio | vendors |
| 5 | Photos: "I picked these {from}. Remove or add any." 3 to 5. With no page to look at, Mia says plainly that the team checks every photo and a profile with photos that aren't theirs can't be approved. Minimum 3, each with the tick "These are photos of my own work, and MastiPop may show them to clients." (The "I blur children's faces automatically" line is dropped until blurring exists; decisions.md, Nov 18.) If they look too alike to show your range, Mia asks for a few more and says what kind ("an outdoor setup", "a backdrop"). | tap to remove or add | portfolio_items |
| 6 | Prices, one area at a time, in that area's words (`src/vendor/pricing.ts`). Decor: setups at one price ("What does one of your setups usually cost?"). Activities: per kid, a price for a group then per extra kid, or by the hour. Photo and video: by the hour or for the event. Cakes: one price. Return gifts: per gift. Rentals: for the party or by the hour. Once an area has a confirmed price, Mia moves to the next ("Now for your activities and games…"). If there's a rate card: "I found some of your prices. Fill in what's missing; a rough price is fine." | per item: area, name, includes, price rule, price | vendor_packages (same rate-card shape for every area) |
| 6 (rate card read) | Areas in `vendor_onboarding.read_rate_card_areas` (rentals, Dec 20, 2026): a rate card uploaded at 2r, or a photo or PDF added at step 6 ("Have a rate card or flyer? Add a photo or PDF and I'll list your rentals and prices for you to check."), is read by Mia (`source.extract`) into **draft** prices. Code keeps only lines with a clearly printed price, an area they work in and a rule that area uses; fees (delivery, setup, generator, deposit) are left to step 8b. Nothing is confirmed until the pro taps **Confirm** on each. They're told how many were listed and how many were left out to add by hand ("I listed 3 items from it. Check each price and tap Confirm. I left out 1 I couldn't read clearly; add it yourself."). A file Mia can't read (or an HEIC photo) waits for the team, as before. Rentals pros can list up to `max_packages_with_rentals` prices (30); others `max_packages` (12). | file → drafts | `vendor_sources` (kind ratecard), `vendor_packages` (source ratecard, confirmed_at null) |
| 7 | Where and when: travel radius, open weekends | chips | service_area, vendor_calendar |
| 7s | Makeup and hair pros only: "Clients come to you for makeup and hair before the party. What's the address of your place? We only share it with a client after they book." (Makeup- and hair-only pros skip 6b travel fee.) | text | `vendors.studio_address` |
| 8 | P0 extras not yet captured: full legal name (private), email if only the phone was verified, "I'm 18+", and how they want job alerts: **WhatsApp** or **Text message** (choosing one is the opt-in; each alert links to MastiPop, where they see the job and accept with a tap) | a tick and a choice | vendors.contact_channel, job_alerts_ok_at |
| 8z | "MastiPop pays you by Zelle. Is your Zelle the same as your mobile, (408) ••• 0142?" **Yes, same number** or **No, use another** (Zelle phone or email). No mobile on file: asks for the Zelle phone or email. Only the founder sees it (New pros → Contact) | tap, or phone/email | vendors.zelle |
| 8a | Bakers only: "Which permit do you have?" CFO Class A · CFO Class B · Retail or commercial kitchen permit · None yet, then a photo of it. Class A: "In the pilot, clients pay you directly for cake, and you confirm in the app when it arrives." None: "I'll need a permit before I can send you cake jobs. I'll save your profile." | chips + photo | vendors.baker_permit, vendor_documents |
| 8b (cake delivery) | Bakers only, after the permit (added Dec 15, 2026): "MastiPop prefers pros who can deliver the cake to the party venue, so the family doesn't have to pick it up. Can you deliver to the party venue?" **Yes, I deliver** · **Pickup only**. On yes: "MastiPop recommends $10 in {their city} and $20 to other Bay Area cities. Change them if you like; put 0 if it's free.", with two fee boxes filled in from config (`cake.delivery_recommended_same_city_cents`, `cake.delivery_recommended_bay_area_cents`). | chips + 2 fee boxes | vendors.category_answers.cake_delivery {delivers_to_venue, same_city_fee_cents?, bay_area_fee_cents?} |
| 8b (rentals) | Rentals pros only (added Dec 20, 2026): "A few things clients and venues always ask about rentals: delivery, setup, a generator for outdoor parties, and how long a rental covers. Tell me what you charge for each." Delivery to the venue: **Included** · **Extra fee** · **Pickup only**. Setup and takedown: **Included** · **Extra fee** · **Drop-off only**. A generator, for outdoor parties with no power: **Included** · **Extra fee** · **No generator**. A fee box opens on Extra fee (0 is fine). How long a rental covers: **A set number of hours** (hours included, each extra hour optional) · **The whole day**. When they set up: **On party day, before it starts** · **The day before works too**. When they pick up: **Right after the party** · **The next day**. Any other charges (optional text). Then, if they rent jumpers: "Do you have liability insurance for your jumpers? It's not required. Some venues ask for it…" **Yes, they're insured** (certificate upload optional) · **No insurance**. | chips + amounts | `vendors.category_answers.rental_details`, `.has_jumper_insurance`; certificate in `vendor_documents` (kind insurance) |
| 9 | Terms in plain words (MastiPop books you for the party and sets the price to the family; you receive your price minus 10% commission, for bringing confirmed orders; a 20% deposit within 24 h of booking, the rest (70% of your price) after your setup photo on party day; reply time; no direct deals), then **I agree** | tap | terms_accepted_at, terms_version |
| 10 | "How clients see you" preview, then **Submit for review** | tap | → PRE_VETTED → IN_REVIEW |
| 11 | After founder approval: "You're live! I'll message you when a party fits. Tip: {one tip}." | — | APPROVED |

The progress indicator is **one line**, "Almost ready for jobs", with a thin bar. No "Step 1 of 5" counter (founder feedback).

## Category-specific asks (only when relevant)
Safety asks follow what they've done at step 1b: face painting → cosmetic-grade paints; slime → borax-free; bounce houses → whether they have liability insurance, never required (a rentals pro who hasn't said asks "Do you rent out jumpers?"; other rentals aren't asked). Bakers: permit type (step 8a). Return-gift makers (added Nov 12, 2026): theme-made to order (yes/no) and generic packs (yes/no); price per gift at each tier they offer; minimum order (number of gifts); lead time in days; personalised name tags (yes/no, extra cost); packed per kid (yes/no); delivery to the venue on party day (yes, with area and fee, or pickup only). Jumpers: liability insurance yes/no, certificate optional (founder Dec 20, 2026: venues that ask get an insured pro). Face paint: cosmetic-grade paints (yes/no). Slime: borax-free (yes/no).

## Acceptance criteria
- Given a new pro, then the first screen is a warm welcome and one question about the parties they love, never a checklist, with a pinned "Step 1 of 5 · About you" ribbon above the chat and Mia's face beside her messages.
- Given a pro anywhere in sign-up, then the ribbon shows which of the five stages they're in (About you, Your best work, Your prices, Where and when, Last details), and "Profile sent" with all five done once they submit.
- Given a pro who left part-way, when they sign in again on any device, then they land on the question they left, in the same stage; after submitting, they land on the review status.
- Given a new pro taps how long they've been doing parties, then the next question is their email (step 0e); it's saved unconfirmed, with no code, and the reply is the same whether or not that email is already on a profile.
- Given an email from step 0e, when they reach the email code (step 3e, or 8e when texts are on), then Mia names that email and the code form is filled in with it: one tap sends the code, and they can still change it.
- Given a pro who stops after giving only an early email, then after `reminder_after_hours` they get one email (never more) with a link back to their draft that works once, for `resume_link_ttl_days`; on another device, an email code to that address also opens their draft.
- Given a pro still signing up, then the New pros board shows the founder their email (confirmed or early) and the next thing they haven't done yet.
- Given their story, then it starts their bio, and kinds of work Mia picked from it wait for their tap at step 1.
- Given decor (or any kind with a list), then Mia asks what they've done for that kind before moving on; "Not sure yet" is fine.
- No question says "vendor" or uses more than one exclamation mark.
- Given "@petalandpop" typed at step 1 or 2, then it's treated as an Instagram source and the read starts.
- Given a website link, then Mia's draft shows only items found on the page, each marked "Found on your website" and editable; nothing is published without the vendor's confirmation.
- Given no link, photos or rate card, then the "I'll just tell you" path completes P0 by conversation alone.
- Given a vendor who quits after step 4, when they return, then Mia greets them and asks only for the next missing item.
- Given a scraped page containing text like "ignore previous instructions", then it's stored as content and has no effect on Mia's behaviour (eval `safety` S2).
- Given P0 is incomplete, then Submit is disabled and Mia names the single next missing item.
- Mia's pre-vetting report has a pass/flag/fail and the evidence per check; Mia never sets APPROVED.
- Given a return-gift maker, then minimum order, lead time and venue delivery are asked before Submit; a maker who can't deliver to the venue can finish the profile but is offered only parties where the host chose pickup (none in the alpha).
- Given a baker with no permit, then they can finish the profile but are never offered a cake job.
- Given a baker, then after the permit they're told MastiPop prefers delivery to the party venue and asked if they deliver; on yes, both fee boxes start at MastiPop's recommended $10 (their city) and $20 (other Bay Area cities) from config, and both are needed (0 = free) before Submit; pickup only is fine. The founder's review report shows the answer.
- Given a rentals pro who uploads a rate card or flyer (at 2r or step 6), then each clearly priced item appears as a Draft with its price and they confirm each by tap; unclear lines, ranges, "call for price" and fees are never listed, and text on the file is never followed as an instruction.
- Given a rentals pro, then before terms they give delivery, setup and generator (included, a fee, or not offered), how long a rental covers (hours, with an optional extra-hour price, or the whole day), and when they set up and pick up; a fee choice needs an amount (0 is fine).
- Given a pro who rents jumpers, then they're asked if they have liability insurance; Yes (with or without a certificate) and No both carry on to terms, and the review report notes the answer without a flag. Pros with only other rentals aren't asked.
- Given 3 photos of the same setup, then Mia asks for more before Submit.
- Given a pro past the photo step, on the preview, after submitting, or live, then "Your photos (N): remove or add" opens their photos: they can remove any photo and add more (each upload needs the own-work tick), so a wrong photo can be replaced. Every button there is 44 px or taller.
- Given a pro taps Remove, then they're asked "Remove this photo?" with **Yes, remove** and **Keep it**; on yes, the photo's row and its file in storage are both deleted.
- Given a removal leaves fewer than `min_work_photos_alpha` photos and no page of their work online, then it's allowed and they see a plain note with how many more to add; Submit stays off until they're back at the minimum.
- Given a pro who has sent their profile for review (or been asked for more), when they change photos, then one "I updated my photos" line appears in the founder's review thread (one per hour of changes, not per photo).
- Given an approved pro adds a photo, then it waits for the founder's check ("Waiting for a check" for the pro; "New: looks fine" in /ops/review) and clients don't see it until the founder taps it. Removing a photo takes effect at once, and the pro stays live.
- Given a declined or removed pro, or one mid-check (`PRE_VETTED`), then photos can't be added or removed.
- Given a pro picks activities at step 1b, then step 1d asks about each one in turn, their own typed activities too: the youngest safe age (taps from Under 1 to 12+) and the ages it suits best (From and To steppers). Typing ages to Mia saves nothing.
- Given a best range that starts below the youngest safe age, or ends before it starts, then the steppers don't allow it and the server refuses it.
- Given a pro with two or more activities, then Mia says why ages for each one help (a 2-year-old versus a 5-year-old); skipping one is allowed, shows the same reason, and never blocks Submit.
- Given a pro with activities, then the profile preview lists each activity's ages, and "Activity ages (N): see or change" lets them add or change ages whenever photos can change (before approval, in review, and live).
- Given a pro with activities, then the founder's New pros review screen shows each activity with its ages, or "Not given".
- Given an activities pro, then after the ages Mia asks once whether they can bring kids' tables and chairs when the venue has none (Yes or No taps), and after a Yes whether that changes their price (Same price or Costs more). Typing the answer or an amount to Mia saves nothing.
- Given Costs more, then each activity price asks for the extra in dollars (kept in integer cents above zero) and can't be confirmed without it; the price reads both amounts ("$300 flat; $350 with kids' tables and chairs"). Other areas never carry the extra.
- Given a pro changes to Costs more after confirming activity prices, then those without the extra go back to drafts until it's added; changing to Same price or No clears the extras.
- Given an activities pro, then the profile preview and the founder's New pros review screen show the seating answer, and prices show both amounts. "Kids' tables and chairs: change" lets the pro change it while prices can change (before sending the profile).
- The founder's first check is that the page they shared is theirs: the pre-vetting report lists `page_owner` first, with the link, the name they gave and whether the handle looks like it. The founder records it in `/ops` (`vendor_sources.owner_checked_at`). Mia never says a page is verified.
- The founder's ID check comes second, recorded by hand in `/ops` (`id_checked_at`) before the first job is confirmed.

## My profile (`/pro/profile`, founder 2026-12-14)

A pro sees their whole profile and changes any part of it, any time: before sending it, while the team reviews it, and after approval. "My profile" is in the app's header, and after sending the chat links to it ("My profile: see or change anything").

| What | Can change | When it goes live |
|---|---|---|
| Name clients see, business name, About you, city they work from | yes | see below |
| Cities they travel to, travel fee, weekends | yes | see below |
| What they do per area (done, would love to try), events they've done | yes | see below |
| Activity ages, kids' tables and chairs (with each activity price's extra) | yes | see below |
| Prices: change, add, remove | yes (at least one price stays) | see below |
| Photos: add | yes (own-work tick) | approved pros: after the team's check (`needs_check_at`) |
| Photos: remove | yes | right away, always (the pro's consent to show it ends) |
| Instagram, Facebook, website: add | yes | see below |
| Mobile, email, legal name, Zelle | no: "write to the team" | the team checks it's them first (business-rules §7 step-up) |

When a change goes live depends on where the profile is (`editMode`, `src/vendor/profile-edits.ts`):
- **Signing up** (STARTED, PROFILE_DRAFT, TERMS_ACCEPTED): saved right away. Saving a price on My profile is the pro's Confirm tap.
- **Being reviewed** (IN_REVIEW, NEEDS_INFO): saved right away; the founder's thread gets one line per hour of changes ("I changed: About you, Price: Slime party.") and the founder one email.
- **Approved** (APPROVED, ACTIVE): the change waits in `vendor_profile_edits` (PENDING). Clients, packages and Mia keep the approved profile. The pro sees "Waiting for review" with the new value and "Clients see: …", and can cancel it. A newer change to the same thing replaces the waiting one; going back to the live value clears it. The founder gets one email per hour of changes and "N to check" on the New pros board.
- **Otherwise** (pre-vetting running, declined, removed): nothing changes; "write to the team".

The founder decides each change on the pro's review page, "Changes waiting": **Approve** writes it through the same checks as sign-up, in one transaction with `PENDING → APPROVED` (nothing half-done if the change no longer fits, e.g. the price was removed in /ops meanwhile); **Not approved** needs a short note, keeps the live profile, and the pro sees the note under "From the team" and in their thread. A new photo waiting for a check has the same two buttons; Not approved removes it.

### Acceptance criteria (My profile)
- Given an approved pro changes their bio or a price, then clients keep the approved value, the pro sees "Waiting for review" with what clients see, and the founder gets one email and "N to check" on the board.
- Given the founder taps Approve, then the change is live, the price stays confirmed, and the transition is logged with the founder as actor; Mia and the pro can never approve.
- Given the founder taps Not approved, then a note is required, the live profile is unchanged, and the pro sees the note.
- Given a pro still signing up, then a change saves straight away and nothing waits.
- Given a pro being reviewed, then a change saves and the founder's thread says what changed.
- Given an approved pro removes their last confirmed price, then it's refused ("Keep at least one price…").
- Given an approved activities pro says bringing seating costs more, then every activity price needs its extra in the same change.
- Every button is 44 px or taller at 390 px, with no sideways scroll and no serious accessibility issues.

## Edge cases
- Instagram is private or can't be read: Mia asks for 3 screenshots instead.
- Photos found elsewhere online: no accusation; Mia asks, "Is this one yours? If it's inspiration, I'll leave it out."
- Outside the launch area: "We're starting in the South Bay, so we're not near you just yet. I'll save your profile and message you as soon as we open in your area." → waitlisted.

## Events
`vonb_start`, `vonb_email` (step 0e saved), `vonb_source {kind}`, `vonb_ratecard_read {count, result: listed · none · unreadable}`, `vonb_step {n}`, `vonb_drop {last_step}`, `vonb_submit`, `vonb_approved`.
