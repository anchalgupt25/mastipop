# Message templates

> Status: DRAFT. WhatsApp templates must be **submitted for approval in week one** (approval can take days) and must qualify as *utility*, since marketing templates to US numbers are blocked. Variables are `{{name}}`; every value comes from code.

## WhatsApp: vendor (business-initiated, need approval)
| Name | Text | Buttons |
|---|---|---|
| `job_offer` | Hi {{name}}, it's Mia from MastiPop. A new party job for you: {{category}}: {{job}}. {{date}}, {{arrival_window}}. {{city}} (full address once booked). You receive: {{pay}}. Details and photos: {{link}}. Can you take it? Please reply by {{reply_by}}. | View job · Not available |
| `job_offer_reminder` | Hi {{name}}, just checking on the {{date}} {{category}} job ({{pay}}). I'll offer it to someone else after {{reply_by}}. | View job · Not available |
| `photo_check_update` | Hi {{name}}, the host replied about the design for {{date}}. Take a look and accept if it works for you. | View job |
| `offer_closed` | No worries, I've offered the {{date}} job to another vendor. I'll send you the next one that fits. | — |
| `hold_released` | Hi {{name}}, the family didn't book the {{date}} party, so your date is free again. Thanks for holding it. | — |
| `booked` | Great news, {{name}}! The {{date}} job is booked. Address, timings and the agreed design are in the app. Your first payment ({{deposit_pay}}, 20% of your price) will be sent by {{deposit_pay_date}}. | View job |
| `direct_payment_check` | Hi {{name}}, the family says they've sent {{amount}} by Zelle for the {{date}} cake. Please confirm once it arrives. | Received · Not yet |
| `details_check` | Hi {{name}}, final details for {{date}}: {{kids}} kids, {{changes}}. | Got it · I have a question |
| `reconfirm` | Hi {{name}}, all set for tomorrow, {{date}}? Arrive by {{arrive_by}}. | On track · There's a problem |
| `arrival_check` | Hi {{name}}, your arrival window starts now. | Arrived · Running late |
| `setup_photo` | Please send a photo of the setup when you're ready. Thank you! | — |
| `payout_sent` | Hi {{name}}, MastiPop sent {{amount}} by Zelle for {{date}}. Reference {{ref}}. | — |
| `onboarding_nudge` | Hi {{name}}, your MastiPop profile is almost ready. One thing left: {{next_item}}. | Continue |
| `youre_live` | You're live, {{name}}! I'll message you when a party fits. Tip: {{tip}} | Open app |

### Pro review (slice 3, from the New pros board; sent by WhatsApp or text, the pro's choice, plus email)
Until texting (A2P 10DLC) and WhatsApp templates are live, these are saved in `messages`, not sent; email goes. The founder's own words fill `{{question}}` and `{{note}}`; WhatsApp needs each submitted as a Utility template.

| Name | Text |
|---|---|
| `pro_review_question` | Hi {{name}}, it's Mia from MastiPop. The team has a question about your profile: "{{question}}" You can answer here: {{link}} |
| `pro_review_message` | Hi {{name}}, it's Mia from MastiPop. A message from the team: "{{message}}" You can reply here: {{link}} |
| `pro_approved` | Hi {{name}}, it's Mia from MastiPop. Great news: your profile is approved and you're live. {{note}} I'll message you when a party fits. {{link}} — for a founding pro (only while `founding_pros.enabled`; closed 2026-12-07), {{note}} starts with: "You're one of our founding pros: MastiPop keeps 0% of your price on parties booked until {{date}}. Thank you for your honest feedback along the way." |
| `pro_declined` | Hi {{name}}, it's Mia from MastiPop. Thank you for taking the time to apply. We can't add your profile right now. {{note}} We'd love to hear from you again later. |
| `pro_ask_<id>` (ready-made, below) | Hi {{name}}, it's Mia from MastiPop. {{preset text}} You can answer here: {{link}} |
| `pro_replied` (email to the founder) | {{name}} replied on MastiPop: "{{reply}}" Open their profile: {{ops_link}} |
| `pro_changed` (email to the founder, at most one per pro per hour of changes) | {{name}} changed their profile ({{what}}). Clients see the old version until you approve it. Open their profile: {{ops_link}} (the middle sentence only once they're approved) |

**`vendor_onboarding_reminder` to an early email** (Dec 8): a pro who gave only the step-0e email (not confirmed) gets this one email, never more. Subject "Your MastiPop profile is saved". Text: "Hi, it's Mia from MastiPop. Your MastiPop profile is saved. Whenever you have a minute, the next bit is {{next_item}}. Pick up right where you left off: {{resume_link}}" then "If this wasn't you, just ignore this email. We won't send another." `{{resume_link}}` is `https://mastipop.com/pro/r/{token}`: works once, for `resume_link_ttl_days`; a used or expired link opens sign-in.

In the pro review and reminder messages, `{{link}}` is `https://mastipop.com/pro/signin`: the pro signs in with a code and lands on their own profile (already signed in on that phone: straight there). A bare `/pro` would start a new sign-up on a phone with no session.

**Ready-made asks** (`config/pro-review-presets.json`; the founder picks one on the board). Each is its own Utility template with only `{{name}}` and `{{link}}` as variables, so Meta can approve it and it can always be sent. Submit all of these when the WhatsApp sender is Online:

| Name | Text |
|---|---|
| `pro_ask_more_photos` | Hi {{name}}, it's Mia from MastiPop. Could you add 2 or 3 more photos of parties you did yourself? A full setup works best. You can answer here: {{link}} |
| `pro_ask_own_work` | Hi {{name}}, it's Mia from MastiPop. Are all of your photos from parties you did yourself? If any are inspiration, let us know and we'll leave them out. You can answer here: {{link}} |
| `pro_ask_share_page` | Hi {{name}}, it's Mia from MastiPop. Do you have an Instagram, Facebook page or website we can look at? Please add the link. You can answer here: {{link}} |
| `pro_ask_prices` | Hi {{name}}, it's Mia from MastiPop. Could you take another look at your prices? A couple of them look different from what we usually see for this kind of work. You can answer here: {{link}} |
| `pro_ask_permit` | Hi {{name}}, it's Mia from MastiPop. Could you add a photo of your baking permit? You can answer here: {{link}} |
| `pro_ask_insurance` | Hi {{name}}, it's Mia from MastiPop. Could you add a photo of your liability insurance certificate? You can answer here: {{link}} |
| `pro_ask_travel` | Hi {{name}}, it's Mia from MastiPop. Which cities are you happy to travel to for weekend parties? You can answer here: {{link}} |
| `pro_ask_quick_call` | Hi {{name}}, it's Mia from MastiPop. Could we have a quick 10-minute call this week? Reply with a day and time that suits you. You can answer here: {{link}} |

The Vision doc's WhatsApp-only flow had **Accept · Not available · Price too low** buttons on `job_offer`. Since the pivot, commitments happen in the app, so the template links to the job. Decided (Q5): vendors accept only in the app.

## Replies inside the 24-hour window (no approval needed)
| After | Mia says |
|---|---|
| Accept | Thank you, {{name}}! You're holding {{date}} for this job. I'll confirm once the family books, usually within 48 hours. |
| Not available | No problem, thanks for letting me know so quickly! I'll send you the next job that fits. |
| Price too low | Thanks for being upfront, no worries! I'll check with other vendors for this one. If you'd still like it at {{pay}}, tap below before {{last_call}}, as long as it's still open. [I'll accept at {{pay}} · Not this time] |
| Late accept, still open | Wonderful, it's yours! You're holding {{date}}. |
| Late accept, filled | Thank you so much! This one has just been taken, but I'll keep you in mind for the next job. |
| Photo check, comments sent | Thanks, I've noted exactly that. I'll show the host a version with your changes and come back here. The job stays held for you. |
| Photo check, agreed | Good news! The host is happy with the updated version. Here's what was agreed: {{points}}. You can accept now. |
| Free text | Thanks! I've passed your message to the MastiPop team; they'll reply here shortly. |

## WhatsApp: host (utility, after booking only)
`booking_confirmed`, `vendors_confirmed` ("Your pros are ready. Book by {{time}}"), `payment_reminder` ("{{amount}} is due on {{due_date}} by Zelle"), `photo_check_host` ("Your {{category}} pro has a note on the photo you shared. Take a look."), `details_check_host`, `party_eve`, `setup_done` (with photo), `feedback`.

## SMS (Twilio Verify)
- Code: "{{code}} is your MastiPop code. It expires in 10 minutes. Don't share it."

## Email
| Name | When | Subject |
|---|---|---|
| `waitlist_host` | waitlist join | You're in! You'll be first to try MastiPop 🎈 |
| `waitlist_vendor` | waitlist join | You're on the list, and first in line when MastiPop opens |
| `workshops_signup` | /workshops step 1, new email only (HTML + text in `src/workshops/email.ts`) | Thanks for joining the MastiPop Workshops list |
| `signin_code` | sign-in | Your MastiPop code: {{code}} |
| `package_saved` | Save my package | Your party plan for {{child}} |
| `package_checkin` | 48 h after save, no hold | {{child}}'s party plan, and invites when you're ready |
| `package_review_new` | parent finishes planning; Mia's pick waits for the founder (to `OPS_ALERT_EMAILS`, plus a text to `OPS_ALERT_PHONE` once texting is set up) | Review package #{{ref}}: {{date}} in {{city}} |
| `job_asks_review` | Mia has planned the job asks; they wait for the founder (decisions 2026-12-21; to every `OPS_ALERT_EMAILS` address) | Approve job asks for #{{ref}}: {{date}}, {{time}} in {{city}} (what the family wants, each pro with level and price per size, the ask wording, when Mia sends them on her own, link) |
| `job_asks_reminder` | 2 h after, then every 4 h while waiting; not 11:30 pm to 8 am | Reminder {{n}}: job asks for #{{ref}} are waiting (Mia sends them at {{time}}) |
| `job_asks_auto_sent` | no answer in 12 h, Mia sent them as planned | Mia sent the job asks for #{{ref}} |
| `package_review_reminder` | 8 h after, then every 4 h until approved; not 11:30 pm to 8 am | Reminder {{n}}: package #{{ref}} is waiting for you (Overdue: … once past the 48 h promise) |
| `package_ready` | the founder approves the package (to the parent) | Your package for {{child}}'s party is ready (one-tap link straight to the package; no prices in the email) |
| `package_held` | host taps Hold my date (to the founder, OPS_EMAILS) | Held: {{date}} in {{zip}}, {{total}} |
| `booking_receipt` | booked | {{child}}'s party is booked (payment plan, Zelle instructions, cancellation rules) |
| `payment_due` | T−4 and T−1 evening | {{amount}} due for {{child}}'s party on {{due_date}} |
| `guest_invite` | host taps "Email it for me" | {{from_line}} invites you to {{child}}'s party |

### Waitlist emails: HTML + plain text (updated 2026-11-11)

Both waitlist emails send as **HTML with a plain-text fallback**. HTML lives in `docs/email-templates/` (`waitlist-host.html` pink, `waitlist-vendor.html` marigold; previews in the same folder). The only variable is `{{first_name}}` (first word of the name, HTML-escaped). Build notes:
- `resendTransport` sends `text` only today; add an optional `html` field to the message and pass both to Resend.
- Inline styles and tables only (email clients strip `<style>` and flexbox). Icons are emoji, no hosted images.
- Replies go to `CONTACT_EMAIL` (reply_to); the founder reads them. Both emails ask for a reply on purpose.
- Plain text must match the HTML copy:

`waitlist_host` (text)
> Hi {{first_name}}, you're in! 🎉
> You'll be first to hear when our pilot goes live, with a free invite to plan your party.
> How it works: tell Mia about your party → get one package from vetted local vendors → enjoy the party.
> One price for your whole party. Every pro is vetted by MastiPop, and nothing is added at checkout.
> Party coming up? Just reply with the date.
> Know a parent planning a party? Share mastipop.com with them.
> Talk soon, Mia, from MastiPop

`waitlist_vendor` (text)
> Hi {{first_name}}, welcome aboard! 🙌
> You're first in line when our South Bay pilot goes live. We'll reach out to get you set up.
> What you get: jobs with the theme, photos and date already worked out · less back-and-forth · confirmed bookings on your calendar.
> Get a head start: reply with your Instagram or website, and a rate card if you have one.
> Excited to work together, Mia, from MastiPop

Never say vendor jobs are "pre-paid".

Copy rules: short, warm, specific; no pressure language; every number from code. Where a host message mentions price, it may include "One price for your whole party. Every pro is vetted by MastiPop, and nothing is added at checkout." It never says the family pays the pros' own prices, or that there are no fees or markup, and never names a pro or a pro's price (principal model, 2026-12-14).
