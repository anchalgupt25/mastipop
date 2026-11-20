# 05 · Pro onboarding chat (vendors; people read "MastiPop Pros")

> Status: DRAFT from the vendor prototype (v11, chat-first start) and Vision doc §Vendor onboarding flow. Prototype: MastiPop Vendor Prototype.

**Goal:** A vendor goes from "just opened the link" to a profile ready for approval, in one friendly conversation with Mia. **One question at a time; any one source is enough to move on.**

## Principles
- **Warm, never transactional (founder, Nov 20).** This is a conversation between Mia and a fellow party person, not a form. MastiPop needs pros more than they need us, so every line should make them glad they're signing up: ask about their work before anything else, respond to the specifics with real appreciation, and never say "required", "mandatory" or "complete this step". Every question can be answered in their own words; chips are shortcuts.
- Never show a list of everything that's needed. Show only the next thing.
- Import before asking: if the vendor shares a link or a file, Mia drafts services, prices and portfolio from it, and the vendor confirms or edits each item.
- Cheap checks first: pre-vetting runs before anything sensitive.
- Resume anywhere: the draft saves after every answer. A vendor who stops gets **one** reminder, about the next missing item only.
- Commitments by tap: "I agree" and "Submit" are buttons.

## Conversation
| # | Mia | Vendor can answer with | Saved to |
|---|---|---|---|
| 0 | "Hi, I'm Mia from MastiPop. I'm so glad you're here. We plan kids' birthdays and baby showers for South Bay families, and we're looking for talented pros like you to bring them to life. To start, tell me a little about you: what kind of parties do you love doing?" | their own words (saved as their story by code; it starts their bio) · **I'd rather get straight to it** | vendors.story, bio |
| 0b | "What would make partnering with MastiPop worth it for you? Pick anything that matters, so I know what to look out for." | chips (More bookings · Filling quieter weeks · Bigger, more creative parties · Less back-and-forth with clients · Getting paid on time · Reaching new families and areas · Steady, reliable income) or their own words. Never promised back to them. | vendors.motivations |
| 1 | "What do you bring to a party? Pick everything you offer, and I'll match you with requests that suit you." If Mia picked kinds of work from their story: "From what you've told me, I've picked these. Is there anything else you bring to a party?" (pre-ticked; **Continue** is the tap) | chips (Decor · Balloons · Slime and crafts · Face painting · Photography · Cakes · Return gifts · Rentals) or free text ("balloon decor") | `vendor_services` drafts, flag categories_ok |
| 1b | One kind of work at a time: what they've done before, so new requests go to the right pros. Decor: "Tell me more about your decor. Some families want just a backdrop, others want the whole venue done, from the entrance board to the table centrepieces. What have you done before? I'll send you requests that match." | chips per kind (`SPECIALTIES` in `src/vendor/categories.ts`, e.g. decor: Backdrops · Full venue decor · Table centrepieces · Entrance and welcome boards · Cake table styling · Themed props and cut-outs · Ceiling and drapes · Outdoor setups), their own words, or **Not sure yet** | vendor_services.specialties |
| 2 | "I'd love to see your work. Where can I find it? Your Instagram, Facebook page or website is perfect. Paste it below, or pick one of these." | link · **Send my rate card** · **Add a few photos** · **I'll just tell you** | `vendor_sources` |
| 2a | (link or file) "Thanks! Give me a few seconds to look." → reading screen → draft profile | review and edit | services, packages, portfolio |
| 2b | (I'll just tell you) "What's your name, and your business name if you have one?" → "Which city do you work from?" | text | vendors |
| 3 | "I found this contact {where}. I'll send a code there to confirm it's you." (or asks for phone/email) | phone or email → code | phone/email verified |
| 4 | "Here's what I found {from}. Everything is editable, and nothing goes live until you say so." | edit business, display name, area, bio | vendors |
| 5 | Photos: "I picked these {from}. Remove or add any." Minimum 3, each with the tick "These are photos of my own work, and MastiPop may show them to parents." (The "I blur children's faces automatically" line is dropped until blurring exists; decisions.md, Nov 18.) If they look too alike to show your range, Mia asks for a few more and says what kind ("an outdoor setup", "a backdrop"). | tap to remove or add | portfolio_items |
| 6 | Prices: "I found some of your prices. Fill in what's missing; a rough price is fine." If there's no rate card, Mia builds one: "What do you usually charge for a 2-hour kids' party?" | per package: name, includes, price | vendor_packages |
| 7 | Where and when: travel radius, open weekends | chips | service_area, vendor_calendar |
| 8 | P0 extras not yet captured: full legal name (private), email if only the phone was verified, "I'm 18+", WhatsApp alerts opt-in | short questions and checkboxes | vendors |
| 8a | Bakers only: "Which permit do you have?" CFO Class A · CFO Class B · Retail or commercial kitchen permit · None yet, then a photo of it. Class A: "In the pilot, families pay you directly for cake, and you confirm in the app when it arrives." None: "I'll need a permit before I can send you cake jobs. I'll save your profile." | chips + photo | vendors.baker_permit, vendor_documents |
| 9 | Terms in plain words (10% commission taken from your price; 20% paid 24 h after booking, 80% after your setup photo on party day; reply time; no direct deals), then **I agree** | tap | terms_accepted_at, terms_version |
| 10 | "How parents see you" preview, then **Submit for review** | tap | → PRE_VETTED → IN_REVIEW |
| 11 | After founder approval: "You're live! I'll message you when a party fits. Tip: {one tip}." | — | APPROVED |

The progress indicator is **one line**, "Almost ready for jobs", with a thin bar. No "Step 1 of 5" counter (founder feedback).

## Category-specific asks (only when relevant)
Bakers: permit type (step 8a), and which cake types. Return-gift makers (added Nov 12, 2026): theme-made to order (yes/no) and generic packs (yes/no); price per gift at each tier they offer; minimum order (number of gifts); lead time in days; personalised name tags (yes/no, extra cost); packed per kid (yes/no); delivery to the venue on party day (yes, with area and fee, or pickup only). Jumpers: liability insurance certificate. Face paint: cosmetic-grade paints (yes/no). Slime: borax-free (yes/no).

## Acceptance criteria
- Given a new pro, then the first screen is a warm welcome and one question about the parties they love, never a checklist.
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
- Given 3 photos of the same setup, then Mia asks for more before Submit.
- The founder's ID check is recorded by hand in `/ops` (`id_checked_at`) before the first job is confirmed.

## Edge cases
- Instagram is private or can't be read: Mia asks for 3 screenshots instead.
- Photos found elsewhere online: no accusation; Mia asks, "Is this one yours? If it's inspiration, I'll leave it out."
- Outside the launch area: "We're starting in the South Bay, so we're not near you just yet. I'll save your profile and message you as soon as we open in your area." → waitlisted.

## Events
`vonb_start`, `vonb_source {kind}`, `vonb_step {n}`, `vonb_drop {last_step}`, `vonb_submit`, `vonb_approved`.
