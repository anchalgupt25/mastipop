> Markdown export of the MastiPop Vision, Architecture & Requirements doc (rev 98, Nov 9, 2026), https://claude.ai/artifact/2zyADupG9QxWNiAm3JUagy. Background only: where it differs from the files in docs/, docs/ wins.



# MastiPop — Vision, Architecture & Requirements
2026-10-18 · Aanchal Gupta
MastiPop plans done-for-you kids' birthdays and baby showers for Indian families in the South Bay: the host spends 5 minutes on intake and sees one package right away, then gets confirmed vendors within a promised time once they hold the date. Each section below states the MVP (what we build now, to prove the agent loop with real parties) and the North Star (the full product).

## Oct 27 pivot: web-first hosts, vendor app first
Decided Oct 27, 2026. Where this section and an older section disagree, this section wins.
What changed and why. Hosts plan a party once or twice a year and manage somehow. Vendors run their business every day across WhatsApp, texts, Messenger and their own calendars, and only a fraction of the people they talk to book. So the main build effort goes to the vendor side, where the pain is daily, and the host side becomes a website with no install.
 | 
Area | 
Before | 
Now
 | 
Host surface | 
Native host app | 
Mobile-first web app on mastipop.ai (domains to confirm and buy); any other domains redirect there. A native host app comes later, for hosts who want to track a booking
 | 
Host sign-up | 
Phone number and code after two answers | 
None to plan. Email is asked when the host leaves ("Save your package?") or shares it; email and phone at booking
 | 
Host discovery | 
Referrals and invites | 
Plus SEO, AEO and paid search, starting local (South Bay cities, specific activities such as "slime party Fremont")
 | 
Vendor surface | 
WhatsApp in the MVP; vendor app in the North Star | 
Vendor app is the main build: mobile web app (PWA) first, native once vendors use it weekly. WhatsApp stays for alerts
 | 
Vendor onboarding | 
You vet offline and enter vendors by hand | 
In-app onboarding in a few steps (below), then your approval
 | 
Vendor's part in a job | 
Negotiates on WhatsApp | 
Gets a job offer at a set price in the app and accepts or declines; no negotiation
 | 
Revenue | 
10% vendor commission plus a 10% host planning fee ($50 minimum) | 
10% vendor commission (one cut; no separate vendor platform fee) plus a flat host planning fee by package size
 | 
Vendor payouts | 
Zelle by hand until the North Star | 
Stripe Connect from vendor app launch; Zelle only in the pilot
Vendor app v1: onboarding
- 
Services. Pick categories and services (several allowed), set preferences per service (ages, group size, travel area), and note anything they'd like to start offering.
- 
Rate card. Upload a rate card or price list (photo or PDF); Mia turns it into a price sheet the vendor confirms.
- 
Work check. Upload 5–10 photos of past work; personal or family parties count. Every photo goes through a reverse image search, and photos found elsewhere on the web are flagged. Also ask for an Instagram or Facebook page if they have one, and one photo taken in the app of a sample or their setup.
- 
Terms. A plain-language agreement: MastiPop brings booked jobs; you're paid your rate minus a 10% commission; competitively priced vendors get more jobs; the payment schedule; no going around MastiPop.
- 
Identity and payouts. Stripe Connect Express onboarding: US ID check and bank details in one flow, plus tax details (W-9).
- 
Approval. You approve each vendor in the console: ID passed, work check passed, rate card in line with the market average.
Vendor app v1: after approval. A job inbox (offer with brief, date, area and pay → Accept or Not available), a week and month calendar of booked jobs with address, timing, run sheet and notes, availability blocking, earnings, and adding a service to the profile later (each new service gets its own work check).
Host website v1. Intake, package, add-ons, Hold my date and booking as described below, in the browser. The package is a shareable link for a spouse or grandparent, and a host can return to it from the saved-package email. Invites and RSVPs work on the web as already designed.
Sequencing. Recruit and onboard vendors and build the host website in parallel. Early bookings come from the founder's parent community, Instagram and word of mouth, so early vendors get jobs from the start; SEO and AEO build over months.
Agent. Still one agent in two roles. The vendor role shrinks to WhatsApp alerts and questions, because offers, holds and fulfillment steps happen in the vendor app through the orchestrator.
To validate in vendor calls (late Oct 2026): how they get leads and roughly how many convert (estimate: 1 in 10 or fewer); time from first message to a confirmed booking; which platforms they pay today and how much; how they track schedule and payments; whether they'd take fixed-price jobs at their rate minus 10% with no negotiation.

## Vendor onboarding flow
Onboarding is one conversation with Mia, on WhatsApp or in the vendor app, not a form. Mia asks one thing at a time, accepts photos, voice notes, PDFs and links, and skips anything she already has. Every answer is saved through a schema-checked tool into the vendor's draft record, so the steps below are a checklist Mia works through, not screens. Mia collects and pre-vets; she never approves a vendor. You do.
Principles
- 
Import before asking. If the vendor shares an Instagram, Facebook or website link, Mia drafts services, prices and portfolio from it, and the vendor confirms or corrects.
- 
Cheap checks first. Mia's pre-vetting runs before ID and bank details, so a vendor who won't qualify isn't asked for sensitive documents, and MastiPop doesn't pay for an ID check.
- 
Resume anywhere. The draft saves after every answer. A vendor who stops gets one reminder about the next missing item only.
- 
Commitments by tap. Accepting terms and submitting for review are buttons, never a typed "yes".
Steps and what each captures
 | 
Step | 
Captures | 
Needed to move on | 
How Mia gets it
 | 
1. Start | 
WhatsApp number, consent to messages, how they found MastiPop | 
Number and consent | 
Tap on an outreach link, website "Become a vendor", or referral
 | 
2. Basics | 
Name, business name, email, home zip, service area (miles or cities), years doing this, works from home or a shop, languages | 
All but languages | 
Short questions
 | 
3. Online presence | 
Instagram, Facebook, website, Google or Yelp pages | 
Optional; without them, step 6 needs more photos | 
Links; Mia reads the public pages and drafts steps 4–6
 | 
4. Services | 
Per service: category and type, what's included (materials, setup, cleanup), ages, max kids, duration, kids per hour or per attendant, space, surface, power and table needs, indoor or outdoor, mess level, lead time, travel fee, open to custom themes (surcharge, extra lead time) | 
At least one complete service | 
Drafted from step 3 or asked; a voice note like "I also do glitter tattoos" adds a service
 | 
5. Pricing | 
Per service: price rule (flat, tiered, per kid, hourly), minimum, add-ons with prices, public price if different, the deposit and cancellation terms they use today | 
A price for every service | 
Photo or PDF of the rate card, extracted and confirmed line by line
 | 
6. Work proof | 
5–10 photos per service (personal or family parties count), one photo taken in the app now of a sample or their setup, optional short video | 
Minimum photos plus the live photo, per service | 
Uploads; photos imported in step 3 count once the vendor confirms they're their own work
 | 
7. Category requirements | 
Bakers: Cottage Food (Class A or B) or retail permit, and which cake types. Jumpers and large rentals: liability insurance certificate. Face paint: cosmetic-grade paints. Slime: borax-free recipe | 
Required items for their categories | 
Photo of the permit or certificate; yes or no for product questions
 | 
8. Availability | 
Usual days and hours, dates already booked, jobs per day | 
Usual days | 
Message, or connect a Google Calendar
 | 
9. Terms | 
Plain-language summary: 10% commission, 20% on booking and 80% on party day, reply within 4 daytime hours, competitive prices get more jobs, no taking MastiPop clients direct | 
Tap "I agree" | 
Mia explains, answers questions, then shows the button
 | 
10. Pre-vetting | 
Mia's report on authenticity, quality and fit (below) | 
Result: Pass or Review | 
Automatic, usually within minutes
 | 
11. Identity and payouts | 
US ID check, bank details, tax details (W-9) | 
Stripe confirms identity and payout account | 
Stripe Connect onboarding link; the name must match step 2
 | 
12. Your approval | 
Mia's vetting report, the profile as hosts will see it | 
Approve, Needs info, or Not now | 
One screen in the ops console
After approval, Mia sends a "You're live" message with what happens next, how job offers look, and one tip for getting the first job.
Onboarding states: STARTED → PROFILE_DRAFT → TERMS_ACCEPTED → PRE_VETTED (Pass, Review or Not yet) → ID_PENDING → IN_REVIEW → APPROVED, NEEDS_INFO or DECLINED → ACTIVE (first job accepted).

### Pre-vetting by Mia (step 10)
The first vetting pass, run before any ID or bank details. Each check comes back Pass, Flag or Fail with the evidence attached, and the report goes to your approval screen.
 | 
Check | 
What Mia looks at | 
Pass | 
Flag or Fail
 | 
Photos are theirs | 
Reverse image search on every uploaded photo; matches against their own Instagram and Facebook posts | 
Photos appear on their own pages, or nowhere else online | 
Flag: found on someone else's site, stock photo sites or Pinterest. Fail: several found elsewhere with no explanation
 | 
Real, active business | 
Account age, posting history over time, real events (venues, kids, setups) rather than only product shots, local followers, reviews and recommendations | 
A history of real parties over months | 
Flag: new account, very few posts, or no reviews. Not a fail on its own: home vendors starting out are welcome
 | 
Consistent identity | 
Business and personal names across pages, the profile and, later, the ID | 
Names line up | 
Flag: different names with no explanation
 | 
Claims match evidence | 
Each service claimed against photos showing it | 
Every service has proof | 
Flag that service as "new": needs the live photo plus a sample or trial job before it's offered to hosts
 | 
Work quality | 
Mia rates photos 1–5 per service on finish, neatness of setup, theme consistency and visible safety | 
Average 3 or more | 
Review: below 3
 | 
Image red flags | 
Watermarks, AI-generated images, the same setup in far-apart cities | 
None found | 
Flag with the image
 | 
Category requirements | 
Step 7 documents present and readable, with names and dates that match | 
All present | 
Fail until provided
 | 
Reviews | 
Public reviews mentioning no-shows, lateness or safety | 
None | 
Flag with a link to the review
 | 
Service area | 
Home zip and area inside the launch area (South Bay) | 
Inside | 
Not yet: waitlisted for their area
 | 
Pricing | 
Prices against the market average for each service | 
Shown as information only; never fails a vendor | 

Minimum requirements to reach Pass: at least one complete service with a price; enough photos plus the live photo for each service; no unexplained photos found elsewhere online; quality average of 3 or more; category documents in place; inside the launch area; terms accepted. Review means you look before ID is requested. Not yet means Mia tells the vendor kindly what's missing or that their area isn't open, and keeps the draft.
No online presence. Allowed. Mia asks for more photos, two live photos (a sample and their setup), and optionally a reference from a family they've worked for. You can approve these vendors for one trial job first.
Reading Instagram and Facebook. Meta restricts automated scraping of its sites. Options: the vendor connects a professional Instagram account through Meta's official login so Mia can read their posts; Mia reads only public pages the vendor shares; or the vendor sends screenshots. Confirm the approach before building.

### Vendor agent across the lifecycle
Onboarding is the first job of the vendor-facing agent. The same agent keeps working for the vendor afterwards; the app shows what it did.
 | 
Stage | 
What Mia does
 | 
Not signed up | 
Drafts a profile from the vendor's public page for outreach ("Your MastiPop profile is 80% ready"); shares real local demand only; answers questions before they commit
 | 
Signed up, not active | 
Keeps availability current from messages or a connected calendar; explains honestly why no jobs have come yet and what one change would help; matches their skills to themes parents ask for
 | 
Active | 
A briefing and prep list for every job ("18 kids: bring 20 kits", leave-by time); passes host questions through without sharing contacts; checks for clashes before an accept; day-of check-in, setup photo, payment notice
 | 
Engaged | 
Weekly digest of earnings, upcoming jobs and local demand; offers to fill slow dates at a lower rate the vendor sets; turns host requests into add-on ideas; adds reviews and setup photos to the portfolio with the vendor's OK
 | 
Slipping | 
Spots slower replies, many declines or falling ratings; asks what changed; adjusts area, days or prices, or offers a pause
Open decision: rules the vendor sets. For example, "auto-accept Saturday jobs within 15 miles at my rate". It's the vendor's decision, but it changes the "commitments by tap" principle, so decide it deliberately.

## Vision and pillars
Positioning: dream celebrations within your budget, for busy parents. The host sees one package and one price; MastiPop handles every vendor behind it.
 | 
Pillar | 
Promise | 
Owned by
 | 
Curation | 
One package that fits the budget and what matters most, with priced add-ons to customise | 
Host role + orchestrator's pricing
 | 
Supply | 
Vetted local vendors with known prices, add-on prices and availability | 
Vendor role + vendor catalog
 | 
Reliability | 
Every booked job shows up on time and matches the brief, with photo proof | 
Vendor role (fulfillment phase)
 | 
Money | 
Deposits in, payouts out, margin protected | 
Payments
 | 
Control | 
You see and can override every step, and every step is logged | 
Ops console + audit log
Design principles (both phases): the orchestrator is code and makes every decision; the LLM, one agent in two roles, only talks to people. Money, dates and times come from code, never model-written text. Vendors commit by tapping buttons, not by the model reading "yes". Real vendor portfolio photos show the host how things will look, not AI mockups.

## North Star vs MVP at a glance
The MVP keeps the agent loop and the host experience whole, and does vendor onboarding and payouts by hand.
 | 
Dimension | 
MVP | 
North Star
 | 
Host surface | 
Web app on mastipop.ai: intake chat, package, add-ons, pay; no install | 
Same, plus self-serve changes and rebooking; optional native app for tracking a booking
 | 
Vendor surface | 
Vendor app, mobile web first: onboarding, job offers, calendar, run sheets, proof photos, earnings; WhatsApp for alerts | 
Native vendor app; WhatsApp stays for alerts
 | 
Vendor onboarding | 
In-app: services, rate card, work check, terms, ID and payouts via Stripe Connect; you approve each vendor | 
Same, with automatic approval for proven categories
 | 
Categories | 
Decor, cake (direct sale from the baker), photography, activities (crafts such as slime, face painting and balloons, sports, Lego, gaming, entertainers), return gifts, rentals (tables and chairs, yard games, jumpers). The host handles venue and food. | 
Adds food: caterers and home cooks
 | 
Package | 
One package with priced add-ons | 
Same, personalised from past bookings
 | 
Invites | 
Shown on home page, unlocked after booking: themed invite link shared via share sheet, RSVPs update headcount | 
Send from phone contacts, guest reminders, day-of updates and photo album
 | 
Host payments | 
Stripe: 30% deposit, 70% auto-charged 2 days before | 
Same
 | 
Vendor payouts | 
Stripe Connect from vendor app launch; Zelle by hand only in the pilot | 
Same
 | 
Approvals | 
You approve each package and each vendor message batch | 
Auto-send for proven categories; you handle exceptions
 | 
Geography | 
South Bay | 
More metros, same playbook
 | 
Volume | 
10–20 parties | 
Hundreds per month

## Brand
The app is MastiPop and its planner is Mia: one name for the company, one for the helper parents talk to. Vendors see her as "Mia from MastiPop" on WhatsApp.
 | 
Element | 
Choice
 | 
Logo | 
Wordmark "mastipop" with the "o" drawn as a coral balloon on a string (to redo for the new name)
 | 
App icon | 
Cream "m" with the coral balloon, on deep green
 | 
Mia's avatar | 
Coral circle with three white typing dots: a balloon that is also a chat bubble
 | 
Colours | 
Paper #FBF7F1, ink #23302A, deep green #2F4A3A for buttons, coral #E98C7A for Mia; marigold #F0A93B, sage #7FA58A and sky #8DB7D3 as party accents
 | 
Type | 
Bricolage Grotesque for headings and the wordmark; Figtree for body text
 | 
Motifs | 
Bunting flags for progress, the invite card that fills in as the host talks, confetti on booking
The balloon in the logo is Mia, so the logo, the avatar and the home page each have one job. Run an App Store and USPTO search on "MastiPop" and the balloon mark before launch.

## Architecture
One agent, MastiPop, talks to people in two roles: host-facing and vendor-facing. One code orchestrator owns every decision and is the only component that writes state. Since the Oct 27 pivot, the MVP includes the vendor app and Stripe Connect payouts; the core loop doesn't change.
A role reports what a person said ("vendor is free", "host picked the bigger arch"); the orchestrator decides what happens next and tells a role what to send. In the North Star, the vendor app calls the orchestrator directly, with no role in between.

## Agent: one MastiPop, two roles
MastiPop is one agent with one persona, run in two roles. Each role has its own prompt, tools and data view; neither chooses vendors, sets prices or moves a booking forward.
 | 
Role | 
Talks to | 
Owns | 
Tools it may call | 
Never does
 | 
Host role (LLM) | 
The host, in the app | 
Intake, venue help, presenting the package, add-on choices, RSVPs | 
save_answer(field, value) (schema-checked), get_intake_state, show_summary, suggest_themes, suggest_venues, get_package (read only), escalate_to_ops | 
Quote a price it didn't read from get_package; promise a vendor or a date; confirm the booking (the host's Pay tap does)
 | 
Vendor role (LLM) | 
Each vendor, in one continuous WhatsApp thread | 
Negotiation phase: availability asks, holds, questions about the brief. Fulfillment phase: booked notice, reminders, reconfirmation, arrival check-ins, setup photos | 
Negotiation: get_job_brief, report_outcome(intent, confidence). Fulfillment: get_run_sheet, save_proof_photo, report_issue(severity). Both: escalate_to_ops | 
Accept, decline or agree a price on the vendor's behalf; contact a vendor the orchestrator didn't pick; choose a replacement vendor
 | 
Orchestrator (code) | 
Nobody directly | 
Booking states, vendor order, holds, timers, pricing, payment triggers; sets the vendor role's phase | 
Everything: it is the system | 
Talk to people
Why one agent with two roles. Roles are split by audience, not by step, so each vendor has one conversation from "are you free?" to "send a setup photo". Scoped data views make it impossible for the host role to see vendor costs or margin, or for the vendor role to see the host's budget. Roles can be merged or split later without rearchitecting, as long as three things hold: decisions stay in the orchestrator, each role reads only its own view, and roles never message each other.
Phase switch. The orchestrator sets the vendor role's phase from the booking state: before BOOKED it negotiates; from BOOKED onward it handles fulfillment. The phase decides which tools and templates the role gets.
Who picks the next vendor: the orchestrator. Only it can see every booking at once, which the hold rule needs: a vendor held for one host is skipped for overlapping requests from another.
Venue suggestions: the host role also gets suggest_venues(area, indoor_outdoor, guests, date), a read-only search of the curated venue list. If nothing in the list fits, it says so and alerts you rather than suggesting a venue from general knowledge.
Free text from vendors is buffered for about 20 seconds, combined into one message, then sent to the vendor role, which returns an intent (available, unavailable, question, price change, running late, other) and a confidence score. Clear intents get the matching buttons re-sent for the vendor to tap. Anything unclear goes to your inbox.
North Star: the same agent and roles. The vendor app talks to the orchestrator directly, so the vendor role shrinks to WhatsApp alerts and questions; the host role also handles self-serve changes after booking.

## Host journey and requirements
Intake starts with the venue, because it decides what's possible for decor, activities and setup. A host without a venue gets help choosing one first. Once the venue is set, the host sees one package right away, built from vendors' price sheets and availability calendars, and tunes it with priced add-ons. Vendors are contacted only after the host taps Hold my date; once they confirm, the host books with a 30% deposit.
- 
Intake (about 5 minutes, in the app). Preset pills plus free text, one question at a time, skipping anything already answered:
- 
Occasion and who it's for: child's name and the age they're turning (or due month for a shower), and what they love right now (characters, colours, activities). Gender is optional.
- 
Date: fixed, or a flexible range (flexibility helps vendor availability)
- 
Venue: booked → address, indoor or outdoor, the venue's rules on outside vendors, setup access time, power, parking, highchair and stroller space. Not booked → venue help (below), and intake resumes once it's booked.
- 
Guests: adults and kids, and the kids' ages
- 
Budget for everything except venue and food, as a range, then confirmed as one "up to" number
- 
Theme: the host has one, or the agent suggests a few from the child's favourites
- 
Vision: pick inspiration photos, filtered to what fits the budget and venue type, drawn from vendors' real portfolios; then one open question, "What should the kids remember?"
- 
Priorities: each category set to include, skip or I'll handle it, and each included one rated 1–5
- 
Cultural elements, cake allergens, caterer arrival and food serving time, must-haves and dealbreakers
- 
Decision-makers and WhatsApp numbers
- 
Summary and Confirm. The host taps Confirm and the package appears straight away. No vendor has been contacted yet.
- 
Package. One package: per category what's included, with the vendor's real photos; a timeline of the day; one total. Underneath, add-ons and swaps with prices ("Bigger balloon arch +$80", "Simpler cake −$40"). Prices come from price sheets and hold for 7 days; dates are checked against vendors' calendars and labelled "Dates confirmed when you hold".
Hold my date. The host taps Hold my date: a refundable $25 hold at launch, credited to the deposit, and just a tap during the pilot. Only now does the package reach your approval queue and do vendor asks go out. Mia promises a time: "I'll confirm your vendors by 6 pm tomorrow."
- 
Tune and book. Each add-on tap updates the total instantly, before or after the hold. Once every vendor has accepted, the host has 48 hours to book: Book takes the 30% deposit through Stripe and saves the card for the balance.
- 
Anything else. "Want something different? Ask Mia" sits on the package. Changes already on a vendor's price sheet (a bigger arch, switching to a magician) update the total at once; anything else goes to you, not to vendors, and you answer or add it as a priced add-on.
- 
Before the party. Final headcount check at T−7; balance notice at T−3; 70% charged automatically at T−2; "All set" message at T−1.
- 
On the day and after. Live updates (decorator arrived, setup done, with photo); feedback at T+2.
Package screen, built so the host doesn't shop around.
- 
Each item says why it's there, from the brief: "From the photo you picked", "Eggless, as you asked", "So the kids remember the magician".
- 
A budget bar shows the total against the host's budget. A status line says where the dates stand: before a hold, "Prices good until Wed, Dec 2. Dates confirmed when you hold"; after vendors confirm, "Your vendors are holding Sat, Dec 5 until Wednesday 6 pm".
- 
Activities are picked in place, each with its price difference: games host (included), face painting, balloon twisting, glitter tattoos, magician, or face paint plus balloons. An answer like "meeting the magician" pre-selects it, still within budget.
- 
Return gifts: a theme craft kit (included), a personalised name gift, or "I'll buy them", which takes the cost off and shows curated shopping links.
- 
"Mia takes care of all of it" lists what the host would otherwise do alone: briefing every vendor, reminders, setup photos, a backup vendor, one payment.
- 
A decision-maker added during intake gets the package on WhatsApp for a thumbs-up, so the decision stays in the app.
- 
Leaving the package opens a sheet: keep looking, or "Save my package", which asks for an email and sends a link to come back. Meta blocks marketing templates to US WhatsApp numbers, so nudges go by email; WhatsApp is kept for messages about a specific booking (utility templates).
Venue help (no venue yet). The agent asks for indoor, outdoor or no preference, the area, guest count and a venue budget, then shows 3–5 options: city park picnic areas and reservation spots, community centre rooms, party halls, kids' play spaces, and clubhouses where the host is a resident. Each option shows capacity, price range, its rules on outside vendors, and a booking link. A weather rule applies: an outdoor party between November and March gets a covered pavilion or an indoor backup suggested. Options that don't allow outside decor or entertainers are flagged, since they limit the package.
- 
MVP: recommendations only, from a curated list of about 30 South Bay venues you build once; the agent never invents a venue or its rules. The host books the venue; the booking waits in VENUE_PENDING and gets a nudge after 48 hours.
- 
North Star: venue becomes a category, with partner venues booked and priced inside the package.
If the host doesn't act. No hold within 7 days: prices refresh the next time they open the package. Vendors confirmed but no booking within 48 hours: holds are released, vendors get a short release note, and the $25 hold follows the refund rule in Open decisions.
MVP requirements. Host web app on mastipop.ai with no install (intake, package, add-ons, Stripe checkout, booking status, timeline); email for saved packages, and WhatsApp notifications to the host for key moments once booked. Food is out of scope: the host arranges it, and we schedule around it.
North Star additions. Self-serve changes until T−7; rebooking from a past party; packages personalised from past choices; food as a category.

### Party invites and RSVPs
MastiPop is where the host comes for everything about the party, including inviting guests. Invites are shown on the home page from day one, so parents see planning and inviting as one place, but they unlock only once a package is booked, or earlier through the invite-first fallback below. That keeps MastiPop a party-planning service, not another general invites app like Luma or Partiful.
Why it's in the product
- 
Headcount feeds pricing. RSVPs fill in the booking's kids and adults counts, which drive per-head and tiered prices (return gifts, coaches). The T−7 details check opens pre-filled from RSVPs instead of asking the host to count.
- 
Self-promotion. Every invite reaches 20–40 local parents, the exact audience we sell to. The guest page carries a small "Planned with MastiPop" link to the home page, which supports the referral target.
- 
Looks like the party. The invite uses the booked theme, colours and decor photos, so it feels part of the package.
MVP
- 
Home page shows "Invites" next to planning, marked "Unlocks when you book".
- 
After the deposit, MastiPop prompts the host to create the invite: occasion, child's name, date, time and venue are pre-filled from the booking; the host can edit the message.
- 
The invite builder previews the card in the booked theme, with four colour choices, a "From" line and an RSVP-by date that can't fall after the T−7 headcount check.
- 
One invite link per party, shared through the phone's share sheet (WhatsApp, text, anywhere) or copied.
- 
Guest page, kept simple: opens in the browser from the invite link, with no app download or login. It shows the themed invite, date, time and venue area, with Yes, Maybe and Can't make it. The RSVP form asks for a name, adults, kids, kids' allergies, and an optional WhatsApp number for one day-before reminder. The full address, parking and add-to-calendar appear only after an RSVP, so a forwarded invite doesn't spread the address. The same link then becomes the guest's party page: their editable RSVP now, party-day updates and photos later. Never shows vendor names or prices.
- 
Every guest screen has a small "Planned with MastiPop" card. It opens a page for parents: a short sample chat with Mia, the three steps, what's included and "Plan my party with Mia". It sits below the party details and never gets in the way of an RSVP.
- 
Host sees a live RSVP list and can add or edit responses by hand for guests who reply in WhatsApp instead.
- 
RSVP totals update the booking's headcount; changes after T−7 go to you, since vendor prices may change.
- 
Guest details are used only for that party; no marketing to guests unless they opt in.
Invite-first fallback. A host who sees the package but doesn't hold within 48 hours is offered: "Want to send invites first and see who's coming? I'll keep your plan ready." Invites then unlock once date, venue and theme are set. As RSVPs arrive, Mia re-prices the same package to the live headcount ("12 kids confirmed: your package is now $X. Hold your date to lock your vendors."). Track how many invite-first hosts go on to book, since some will use the free invite and plan elsewhere.
North Star
- 
Pick guests from phone contacts and send directly, with no typing of numbers or emails.
- 
Reminders to guests who haven't replied, and a day-before reminder with address and parking, sent only to guests who opt in on the RSVP page.
- 
Day-of updates and a shared photo album for guests.
- 
"Plan your own party" from the guest page, with referral credit to the host.
Concierge pilot test: make a simple invite page by hand for 2–3 parties and measure how many guests RSVP through the link versus in WhatsApp.

## App views and sign-up
The website has four views, and none starts with a sign-up wall: an account is asked for only when there is something to save. The clickable prototype shows them as app screens; the same views now live on mastipop.ai.
 | 
View | 
Who | 
Lands on | 
Account | 
What they can do
 | 
1. Guest | 
Anyone with an invite link | 
The party page, in the browser | 
None | 
RSVP; see the address after RSVP; keep the link as their party page; discover MastiPop
 | 
2. Host, planning | 
A host before booking | 
Home, led by Mia | 
Email when saving; email and phone at booking | 
Chat the brief, pick vision photos, confirm, then see and tune the package
 | 
3. Host, booked | 
A host after the deposit | 
Home with countdown, and My party | 
Email and phone (sign-in by email code) | 
Send invites, track RSVPs, see what's booked, request small changes
 | 
4. Explorer | 
A visitor who hasn't saved anything | 
Explore home, led by Mia | 
None until they save | 
Chat with Mia, open a sample plan, read how it works and FAQs
- 
Earn the sign-up. Planning needs no account. Mia asks for an email only when the host leaves or shares ("Want me to save your package?"), and for email and phone at booking. Sign-in is a code sent to that email, with no password.
- 
One email joins everything. A guest who later plans a party sees the parties they RSVP'd to, and a returning host lands back on their party.
- 
Home is led by Mia. Her card says what's next ("Mira's trucks party is coming together. Next, I need the venue address.") with a reply box. Below it: the party card, the progress flags, and Invites, locked until booking.
- 
My party, after booking. What's booked, with rough timings and vendor types ("Home baker, vetted by MastiPop"); never vendor names or contacts. Small changes until T−7 if the vendor can do them; a new date, theme or vendor usually isn't possible.
- 
Explorer's sample plan uses a real past party once there is one, shared with the family's permission.

## Vendor journey, holds and templates
Since the Oct 27 pivot, offers, holds and fulfillment steps happen in the vendor app: the WhatsApp templates below become alerts that link into the app, and vendors tap Accept or Not available there. The sourcing rules and timers are unchanged.
Vendors are asked only after the host taps Hold my date and you approve the package: one vendor at a time per category, with all categories running in parallel. A vendor who says yes is held for that host until the host books or the booking window ends.
Sourcing rules (orchestrator)
- 
Ask the top-ranked vendor per category. Reply window: 4 hours, counted only between 8 am and 9 pm Pacific. No reply or "can't do it" → next vendor, up to 3 per category.
- 
A "yes" creates a hold for that date and time. While it's active, the orchestrator won't ask that vendor about an overlapping slot for another host, unless they have spare capacity that day (some decorators can do two parties).
- 
The hold ends when the host books (it becomes a booking), or 48 hours after every vendor has confirmed if the host hasn't booked (the vendor gets a short release note).
- 
Worst case is about 12 daytime hours per category, inside the 24-hour promise made at Hold my date. If a category is still open 2 hours before the promised time, you're alerted. Instant packages depend on each vendor's availability calendar, so vendors update it weekly by a WhatsApp utility template, and it's updated after every job they accept.
- 
"Price too low" sends the job to the next vendor right away. The first vendor keeps an "I'll accept at $X" button until a last-call time (next morning, 10 am); if they tap it while the job is still open, it's theirs. Two "price too low" taps for the same kind of job alert you to review that price sheet. Free text from a vendor still goes to you, never straight to the package.
Template-led conversation. Every conversation we start uses a pre-approved template. Each vendor reply opens a 24-hour window for free chat and in-chat buttons (up to 3). Commitments always happen by button.
 | 
Template | 
When | 
Buttons
 | 
job_offer | 
Sourcing: the job, date, arrival window, area (no address), pay, brief link and reply-by time | 
Accept · Not available · Price too low
 | 
job_offer_reminder | 
Halfway through the reply window with no reply | 
Accept · Not available · Price too low
 | 
offer_closed | 
Reply window ended, or the job went to another vendor | 
—
 | 
hold_released | 
Package expired or another vendor chosen | 
—
 | 
booked | 
Host paid the deposit: address, run sheet, "20% deposit sent today" | 
View run sheet
 | 
details_check | 
T−7: final headcount and any add-on changes | 
Got it · I have a question
 | 
reconfirm | 
T−1, 10 am (reminder 3 pm) | 
On track · There's a problem
 | 
arrival_check | 
Start of arrival window | 
Arrived · Running late
 | 
setup_photo | 
Ready-by time: "Please send a photo of the setup" | 
— (vendor sends a photo)
 | 
payout_sent | 
You mark a payout paid | 
—
job_offer wording. "Hi {name}, it's Mia from MastiPop. A new party job for you: {category}: {job}. {date}, {arrival window}. {city} (full address once booked). Pay: {price}. Brief and photos: {link}. Can you take it? Please reply by {reply-by}."
Mia's replies to a tap. These go out inside the 24-hour window the vendor's tap opens, so they need no template approval. Commitments still happen only by button.
 | 
Vendor taps | 
Mia replies | 
What happens
 | 
Accept | 
"Thank you, {name}! You're holding {date} for this job. I'll confirm once the family books, usually within 48 hours." | 
Hold created
 | 
Not available | 
"No problem, thanks for letting me know so quickly! I'll send you the next job that fits." | 
Next vendor asked
 | 
Price too low | 
"Thanks for being upfront, no worries! I'll check with other vendors for this one. If you'd still like it at {price}, tap below before {last call}, as long as it's still open." Buttons: I'll accept at {price} · Not this time | 
Next vendor asked; this offer stays open until last call
 | 
I'll accept at {price}, job still open | 
"Wonderful, it's yours! You're holding {date}." | 
Hold created; the next vendor's ask is released
 | 
I'll accept at {price}, job filled | 
"Thank you so much! This one has just been taken, but I'll keep you in mind for the next job." | 
None
 | 
Free text | 
"Thanks! I've passed your message to the MastiPop team; they'll reply here shortly." | 
Goes to your inbox
Setup. A dedicated business number on the WhatsApp Business Platform through Twilio or similar. Opt-in at vetting. English templates first; submit them in week one, since approval can take days.
North Star. The vendor app handles sign-up, documents, portfolio upload, calendar, offers, run sheets, proof photos and earnings. WhatsApp remains the alert channel, because vendors see it first.

## Booking state machine and timers
A booking moves only through one transition() function that checks the rule, writes the new state and a log row together, and rejects stale updates. Each category has its own vendor request (asked → held → booked → arrived → done → paid) underneath the booking.
 | 
Timer | 
Fires | 
Action
 | 
Venue nudge | 
VENUE_PENDING + 48 h | 
Reminder with the venue shortlist; after a second nudge, alert you
 | 
Promised vendor confirmation | 
Hold my date + 24 h, shifted out of night hours | 
Alert you 2 h before if a category is still open
 | 
Vendor reply window | 
4 daytime hours after each ask | 
Next vendor in the ranked list
 | 
Price validity and booking window | 
Prices: package shown + 7 days. Booking: every vendor confirmed + 48 h, reminder at 24 h | 
Prices refresh; or vendor holds are released and the $25 hold follows the refund rule
 | 
Details check | 
T−7, 10 am | 
Host confirms headcount (pre-filled from RSVPs); vendors get details_check
 | 
Balance | 
Notice T−3; charge T−2 | 
Auto-charge 70%; a failed charge alerts you, never cancels
 | 
Reconfirm | 
T−1, 10 am; reminder 3 pm | 
No reply by 6 pm → you call; by 8 pm → backup vendor
 | 
Arrival | 
Start of each vendor's window | 
No "Arrived" 20 min after the window → alert you
 | 
Setup photo | 
Vendor's ready-by time | 
Stored as proof; shown to host
 | 
Payouts due | 
At booking (20%) and party day after proof (80%) | 
Appear in your payout ledger
 | 
Feedback | 
T+2 | 
Host rating and "would you book again"

## Package and pricing logic
Code builds one package per host from vendors' price sheets, and every add-on the host sees is already priced, so customising never needs a vendor round trip. Nothing here calls the LLM.
Category modes. Each category is weighted (included, rated 1–5), fixed ("spend exactly this much"), skipped (zero, for any category including decor) or host handles (shown as the host's own checklist). A rating of 1 means "minimum only", not "drop it".
Vendor price sheets hold, per package, a price rule and a list of add-ons with their own prices:
 | 
Price rule | 
Example | 
Why it matters
 | 
Flat | 
Lego workshop $350, up to 15 kids | 
Siblings cost nothing until the cap
 | 
Tiered | 
Sports coach $250 up to 12 kids, +$15 per extra kid | 
Grows with kids, not adults
 | 
Per head | 
Return gifts $6 per kid | 
Scales with the guest list
 | 
Hourly | 
Magician $120/h, 1.5 h minimum | 
Time-based entertainers
A package is eligible only if the vendor serves the zip, the kids' ages and count fit, and the venue meets its needs (power, parking, outdoor space).
Building the one package
- 
Vendor-price budget = host budget − the planning fee for that package size. There's no contingency in the host's price; day-of surprises come out of MastiPop's earnings.
- 
Each weighted category gets the cheapest eligible package as its minimum, then a share of the rest by weight (ratings 1→0, 2→1, 3→2, 4→4, 5→7).
- 
If minimums don't fit, the lowest-rated category is dropped and the host is told what adding it back would cost.
- 
Per category, pick the best eligible package under its target. Ties go to style fit (the LLM ranks vendor photos against the theme), then reliability.
- 
Add-ons: up to 2 upgrades and 1 downgrade per category, drawn from the chosen vendor's price sheet so no new vendor is needed.
How MastiPop earns: a vendor commission plus a visible planning fee.
- 
Market average per service. At vetting, record every vendor's rate card and public price. Code keeps a market average for each service (for example, slime party for 15 kids, or face painting per hour), and it's the reference for the two vendor tiers below.
- 
Vendors at or above the market average: offered their quoted price minus a 10% commission. The host's line shows the vendor's quoted price.
- 
Vendors below the market average: offered their quoted price minus only 5%. The host's line is the vendor's price plus up to 10%, never above the market average. A low-priced vendor isn't squeezed, and the host still pays no more than the going rate.
- 
Hosts see one MastiPop price per line, including per-kid extras ("+$15 per extra kid", worked out the same way), then one line at the bottom for the MastiPop planning fee: a flat fee by package size, shown in dollars. Starting bands: $50 for packages under $500 (such as a single activity), $75 for $500–$999, and $100 from $1,000; bands may vary by area later. No "compare at" discounts unless they're real and calculated in code from recorded prices.
- 
Add-ons follow the same tier rule as the vendor's main job; the planning fee applies to the new total.
- 
Guard against inflated quotes: a MastiPop quote above the vendor's recorded public price is flagged to you, since otherwise vendors could add the commission back on and hosts would pay more than going direct.
- 
Vendors are told their tier and commission in their agreement. They never see the host's line price, and hosts never see the vendor's rate.
MVP: vendor price sheets and add-on lists are entered by you during vetting. North Star: vendors maintain them in the vendor app, and food uses the same per-head and tiered rules.
Default package by age. Baby showers and first birthdays lead with decor and cake. From about age 3, an activity leads (slime, crafts, face painting, sports, Lego) and decor becomes a simple add, around $200, rather than the centerpiece. Intake already asks the child's age, so the builder starts from the right template.
Headcount. The package is priced on the host's estimate (for example, 15 kids), and each per-kid line shows its extra rate upfront ("Covers up to 15 kids; +$15 per extra kid"). Final headcount locks at T−7 from RSVPs, and the price moves by exactly that visible rate, so there's no surprise charge.
Cake is priced differently. Because cake is a direct sale from the baker to the host, MastiPop takes no commission from bakers. The package shows it as its own line ("Cake, from the baker, delivered to your venue") at the baker's price, plus any delivery fee; the planning fee covers coordinating it along with everything else.

## Supply: activities, rentals and vendors
Phase 1 covers decor, activities, photography, return gifts, rentals and a theme-matched cake. The host handles venue and food; either can be added later if parents ask for it. The moat is reliable, theme-matched bundles across these categories plus reliability data from real parties, not the vendor list alone.

### Theme-matched activities
- 
Mia shows 4–5 activities that fit the theme, the kids' ages and the venue; the host picks 1–2.
- 
Matching uses each vendor's capabilities (materials, skills, ages, group size, mess level, open to custom), not only the activities they've listed, so "superhero mask-making" can go to a craft host who lists "craft station, ages 4–8".
- 
Each option is labelled Ready to book or Custom: vendor confirms within 24 hours.
- 
Picked activities are combined under one vendor where possible (one arrival, one setup, often a lower price), and split across vendors only if no one can cover both.
- 
For a custom pick, the vendor role sends a structured WhatsApp ask (theme, activity, kids, date, area) with a reply-by time. If it's declined or unanswered, the host gets the closest ready-to-book option. Vendors set any custom surcharge and lead time at vetting, so a price range shows straight away.
- 
A craft the kids take home can double as the return gift, which lowers the package cost.

### Rentals
Kids' and adult tables and chairs, yard games and jumpers, from vendors who deliver and pick up.
- 
Every item is tagged kids, adults or all ages, with an age range: axe throwing and jumbo pong are adults-only, and giant Jenga isn't for toddlers. Mia can then suggest a kids' zone plus an adult corner, such as a jumper and cornhole.
- 
Jumpers need the venue type, flat space, surface (stakes on grass, sandbags on concrete) and power, so intake asks for these even though the host books the venue.
- 
Jumper vendors must carry liability insurance and show a certificate; some parks need a permit for bounce houses.
- 
Negotiate bundle rates with rental vendors.

### Cake permits
Bakers sell directly to the host, so the baker holds the permit, not MastiPop. Home bakers need a California Cottage Food Operation (CFO) registration: Class A covers direct sales (up to $75,000 a year), and Class B adds indirect sales through a permitted retailer (up to $150,000). Cottage foods exclude cream, custard and cream-cheese fillings or frostings, so fresh whipped-cream cakes must come from a bakery with a retail food permit. Vetting asks every baker: "CFO or retail permit, and which cake types?" Confirm with Santa Clara or Alameda County Environmental Health.

### What to collect from every vendor
- 
Price unit (flat, per kid, hourly), minimum, and what's included (materials, setup, cleanup)
- 
Throughput: kids per hour or per attendant, and the cost of a second artist or attendant
- 
Ages served and maximum group size
- 
Travel area and travel fee
- 
Lead time and weekend availability
- 
Deposit and cancellation terms, and whether they accept 20% at confirmation and the rest on party day
- 
Partner rate for regular bookings
- 
Open to theme-based custom work, with surcharge and lead time
- 
Safety: liability insurance, cosmetic-grade face paint, borax-free slime
- 
On-site needs: tables, chairs, power, indoors on carpet

### Vendor pilot (Oct 2026)
Outreach goes out on Facebook, Instagram and WhatsApp without naming MastiPop yet: "a South Bay parent building a kids' party planning service". Interested vendors join the pilot; their WhatsApp numbers are collected when booking starts, and the sign-up link is shared once the app is live.
 | 
Vendor | 
Offers | 
Terms so far | 
Status
 | 
Crafty Little Turtle | 
Slime party: themed slime, scents, charms, aprons, 10 oz take-home tubs | 
$525 for up to 15 kids, +$15 per extra kid; 1.5 h; 1 attendant; setup and cleanup included; ages 4+; travels Bay Area | 
Added to pilot. Follow-ups drafted: kids per attendant, lead time, borax-free, space needs, partner rate
 | 
MG Bobos Face Painting (Luchi) | 
Face painting, balloon twisting, glitter tattoos, glitter bar, airbrush; themed designs | 
$125/h per artist, 2 h minimum; book a second artist for big groups or more hours for one; one artist can do two services (in turn or at once); about 20 kids per artist (about 12/h for face painting); travel = mileage plus any bridge tolls; $30 non-refundable deposit; team often takes last-minute bookings; hypoallergenic, skin-safe professional paints | 
Most answers in. Still open: liability insurance, partner rate, a South Bay travel estimate, and whether 20 kids is per hour or per 2-hour booking
 | 
Party People Rentals | 
Yard games ($20–$50 an item), bundle deals | 
Published price list | 
Outreach drafted

## Payments and money flow
Hosts pay 30% at booking and 70% two days before; vendors get 20% at booking and 80% on party day. Collected cash always runs ahead of what you owe.
Worked example (vendor quotes add up to $1,000; 10% commission; $100 planning fee for a package of $1,000 or more). The host pays $1,100 and vendors receive $900, so MastiPop earns $200: about 18% of what the host pays, or about 15% after roughly 3% card fees. A $300 activity-only booking pays the $50 fee: the host pays $350, the vendor gets $270, and MastiPop earns $80.
 | 
When | 
Host pays | 
You pay vendors | 
Your cash position
 | 
Booking | 
$330 (30%) | 
$180 (20% of $900) | 
+$150
 | 
T−2 | 
$770 (70%, auto-charged) | 
— | 
+$920
 | 
Party day, after setup photos | 
— | 
$720 (80% of $900) | 
+$200
The final $200 is the commission plus the planning fee, before card fees, refunds and any day-of fixes.
MVP
- 
Host side, Stripe. Hold my date takes a refundable $25 hold, credited to the deposit. Checkout takes the 30% deposit and saves the card; the system charges the balance automatically at T−2. A failed charge alerts you and retries; it never cancels the party on its own.
- 
Vendor side, Zelle by hand. The app keeps a payout ledger: who, how much, why (deposit or balance, plus or minus add-ons), due date, and the vendor's Zelle contact. The console shows "Payouts due today"; you send from your business bank account and tap Mark paid, which sends the vendor payout_sent. Zelle offers no API for a business your size, so this stays manual until the North Star.
- 
Records. Collect a W-9 from each vendor at onboarding; confirm 1099 reporting with an accountant.
Cake payments (MVP). The cake line is passed through to the baker in full, with no margin, and never counts as MastiPop revenue. If the lawyer advises against collecting it, the host pays the baker directly through a link in the app, and MastiPop only tracks that it was paid.
North Star. Vendors onboard to Stripe Connect inside the vendor app and add their own bank details; deposits and balances transfer automatically when the booking or proof photo lands. The ledger stays the same, so nothing upstream changes.

## Data model
Postgres; money in integer cents; times stored in UTC and shown in Pacific. One booking record is the single source of truth, and three append-only logs (transitions, messages, approvals) let you replay any party.
 | 
Table | 
Key fields | 
Phase
 | 
hosts | 
name, email, phone (WhatsApp), second decision-maker, zip, referred_by | 
MVP
 | 
vendors | 
name, WhatsApp, opt-in time, categories, capability tags (materials, skills, ages, group size, mess level), open to custom work (surcharge, lead time), kids per hour or per attendant, service zips, travel fee, capacity per day, lead time, permits, insurance, W-9 on file, Zelle contact, partner rate, reliability, response speed | 
MVP
 | 
packages | 
vendor, category, subtype, price rule, kid count and age limits, audience (kids, adults, all ages), what's included (materials, setup, cleanup), venue needs (space, surface, power), look-defining flag | 
MVP
 | 
add_ons | 
package, label, vendor price change, direction (up or down) | 
MVP
 | 
portfolio_items | 
vendor, package, photo, themes, colours | 
MVP
 | 
bookings | 
host, occasion, date and time, adults, kids, kids' ages, venue fields, budget, commission rate, planning fee rate, theme, allergens, caterer timing, state, version, promised_at, prices_valid_until, host hold (amount, paid_at, refunded_at), booking_window_ends_at | 
MVP
 | 
category_prefs | 
booking, category, mode, rating, fixed amount | 
MVP
 | 
jobs | 
booking, category, chosen package and add-ons, brief snapshot, arrival window, ready-by, agreed price, state | 
MVP
 | 
vendor_requests | 
job, vendor, rank, template, reply-by, state (asked, held, declined, no reply, released, booked) | 
MVP
 | 
holds | 
vendor, date, time window, booking, expires_at | 
MVP
 | 
payments | 
booking, kind (deposit, balance, refund), amount, Stripe reference, status | 
MVP
 | 
payouts | 
job, vendor, kind (deposit, balance), amount, due date, method, status, paid_at, reference | 
MVP
 | 
proof_photos | 
job, photo, received_at | 
MVP
 | 
transitions, messages, approvals | 
append-only logs | 
MVP
 | 
invites | 
booking, link slug, message, theme snapshot, created_at | 
MVP
 | 
rsvps | 
invite, guest name, phone (optional), response, kids, adults, allergies, source (link or host-entered), marketing opt-in | 
MVP
 | 
vendor_accounts | 
vendor, app login, Stripe Connect account, onboarding status | 
MVP (vendor app)
 | 
vendor_calendar | 
vendor, date, availability, source | 
MVP (vendor app)
 | 
food_menus | 
vendor, cuisine, veg or Jain or non-veg, per-head rules | 
North Star
The hold rule is a query: before asking a vendor, check holds for an overlapping window that would exceed their daily capacity.
Venue help adds one MVP table, venues: name, type (park, community room, party hall, play space, clubhouse), area, indoor/outdoor/covered, capacity, price range, outside-vendor policy, booking link, notes. Bookings gain venue_status (booked or pending) and an optional link to the chosen venue.

## Infrastructure and data flow
One Postgres database, hosted on Supabase, holds every booking, message and payment, and nothing acts until a record is written there. There is no separate RAG pipeline or vector database in the MVP: the data is structured, so the agent gets exact records through tools, not search results.
Read it top to bottom: people (top row) talk to the agent's two roles; the roles hand what they heard to the orchestrator; the orchestrator writes it to Postgres and decides what happens next. Stripe and timers wake the orchestrator up; photos go to storage, with links in Postgres.
How one party moves through it
- 
Intake. The host answers in the app → the host role turns each answer into a checked field → the orchestrator saves it on the booking. The raw chat is stored too, but the booking record is the truth.
- 
Package. The orchestrator queries the vendor catalog, runs the pricing math and saves a package snapshot. The host app shows it through the host view, which has no vendor costs in it.
- 
Vendor asks. The orchestrator picks a vendor → the vendor role sends a template through Twilio → the reply comes back by webhook, is stored, combined if it arrived in pieces, and classified → the orchestrator updates the request and the hold.
- 
Booking. Stripe's webhook says the deposit is paid → the orchestrator confirms vendors, creates timers and adds payouts to the ledger.
- 
Fulfillment. A timer fires → the orchestrator switches the vendor role to its fulfillment phase → reminders, check-ins, setup photos. Photos go to storage, linked to the job.
- 
Payouts. The console lists what's due → you send Zelle → you mark each one paid.
Stack
 | 
Layer | 
Choice | 
Why
 | 
Database | 
Postgres via Supabase | 
Bookings, payments and payouts need transactions and joins. Supabase bundles login, file storage, scheduled jobs and access rules; it's standard Postgres, so moving off later is easy
 | 
Host login | 
Supabase email login (one-time code); phone number collected at booking | 
Planning needs no account; email brings a host back to a saved package, and the phone number covers WhatsApp updates once booked
 | 
Files | 
Supabase Storage | 
Portfolio photos, inspiration uploads, setup proof. WhatsApp media is copied in on arrival, because WhatsApp's links expire
 | 
Backend | 
One small always-on service (TypeScript or Python) | 
Hosts the orchestrator, the WhatsApp and Stripe webhooks, and model calls
 | 
Timers and jobs | 
A job queue inside Postgres (for example pg-boss) or Supabase scheduled jobs | 
Reply windows, reminders and the T−2 charge survive restarts
 | 
Model | 
Claude API | 
Host role on a stronger model; vendor-reply triage on a small fast one; every call logged
 | 
WhatsApp | 
Twilio or similar | 
Templates, buttons, webhooks
 | 
Payments | 
Stripe | 
Deposit, saved card, T−2 charge
 | 
Ops console | 
Retool or similar, on the same database | 
Admin screens in days instead of weeks
 | 
Host website and vendor app | 
Next.js (React) web app, mobile-first; vendor app as an installable PWA on the same codebase | 
No install for hosts, pages search engines and AI answers can read, one codebase; React Native (Expo) later for native apps
 | 
Monitoring | 
Sentry for errors, PostHog for app events | 
Cheap and standard
How the two roles stay apart in storage
- 
Each role's context is built by one function that reads a database view with only what that role may see.
- 
Supabase row-level security means a host's app can only read that host's own bookings, even if there's a bug elsewhere.
- 
History is kept per thread (the host, or one vendor), never mixed. Each model call gets the current booking state plus recent messages, not the whole history.
Photo matching without a vector database. When a portfolio photo is added, Claude tags it (theme, colours, elements such as a balloon arch or tiered cake). A host's inspiration photo gets the same tags. A database query finds matching packages within budget, and Claude ranks the top 20 or so by look. Add embeddings (pgvector, inside the same Postgres) only once there are several hundred photos and tags start missing good matches.
Decide now: Postgres as the single source of truth; role views and row-level security; messages and state changes logged; money in whole cents; files in storage, never in the database. Later: embeddings, a workflow service, an analytics warehouse, replacing Retool.

### Model choice
Use two models, one per job, chosen by a config flag so either can be swapped without changing code. Model cost is small at this volume (an estimated under $1 per party, against about $200 of MastiPop earnings), so quality, speed and reading messy vendor texts decide the choice.
 | 
Job | 
Starting model | 
Price per million tokens (input / output) | 
Why
 | 
Host role: intake, venue help, package chat | 
Claude Sonnet 5.5 | 
$2 / $10 | 
Fast, careful conversation and tool use; run at low or medium effort so replies feel instant
 | 
Vendor role: reply classification, routine sends; photo tagging | 
Claude Haiku 5.5 | 
$0.10 / $0.50 (prompts under 100k tokens) | 
Fastest and cheapest Claude model, built for classification and extraction; reads images
 | 
Offline: transcript review, building test sets | 
Claude Opus 5.5 | 
$4 / $20 | 
Too slow and costly for live chat
Comparable options to test: OpenAI GPT-6 Sol ($2 / $10) and GPT-6 Luna ($0.10 / $0.50); Google Gemini 3.1 Pro ($2 / $12), Gemini 3.x Flash ($0.75 / $3.75, introductory, reported to double on Jan 1, 2027) and Flash-Lite (from $0.10 / $0.40). Prices as listed Oct 20–22, 2026.
Cost controls. Cache the fixed instructions and tool list (cached input costs 5–10% of the normal price); send non-urgent work such as re-tagging photos through the batch API at half price; log tokens and cost per booking.
The model flag
- 
All model calls go through one function, call_model(role, task, input). Nothing else in the code names a model or a provider.
- 
A config table maps each role and task to a provider, model ID, effort level and fallback, for example host.chat → anthropic / claude-sonnet-5-5 / effort low / fallback openai gpt-6-sol. Changing a row switches models with no deploy.
- 
The function hides provider differences (message format, tool definitions, image input) behind one shape, so prompts and tools are written once.
- 
Rollout by percentage: send, say, 10% of host chats to a candidate model, and compare the logs before switching everyone.
- 
Automatic fallback: if the primary model errors or exceeds a time limit, retry on the fallback and log it.
- 
Every call logs role, task, model, latency, tokens, cost and whether the output passed validation, so a switch is judged on data.
How to decide (test plan)
- 
Collect 20–30 host conversations from the pilot or mock intakes, and 50 real vendor replies, including fragmented and Hinglish ones.
- 
Run them through 2–3 candidates per role.
- 
Score: fields extracted correctly; made-up facts (zero allowed); vendor replies misread; reply speed; tone.
- 
Set the winners in the config table; rerun the test whenever a provider ships a new model.
Sources: Claude models overview, Claude API pricing, OpenAI pricing (BenchLM, Oct 2026), Gemini pricing (BenchLM, Oct 2026).

### Cost per host and per party
AI and messaging cost a few dollars per booked party at most; card fees are the main cost, and conversion matters mostly for your time and vendors' patience. These are estimates, assuming Meta charges about $0.006 per US utility template and nothing for replies inside the 24-hour window, Twilio adds $0.005 per message, and fixed instructions are cached.
 | 
Host outcome | 
What ran | 
Approx. cost to MastiPop
 | 
Saw a package, didn't hold | 
About 30 host-role turns (Sonnet), package and photo matching, login code, email reminders. No vendor contact | 
$0.50–0.70
 | 
Held, vendors asked, didn't book | 
The above, plus about 8 vendor asks (Haiku and about 17 WhatsApp templates) and host updates | 
$0.85–1.10
 | 
Booked, before the party | 
The above | 
about $1.10
 | 
Booked, after booking | 
Vendor role in fulfillment (about 35 templates and 30 replies for 5 vendors), about 10 host updates, 2 small change requests, opt-in guest reminders for 30 guests | 
about $1.10–1.20
 | 
Booked, card fees | 
Stripe, roughly 3% plus 30¢ per charge, on a $1,100 package | 
about $33
 | 
Booked, total | 
 | 
about $35, against about $200 earned
Stress test: 1 in 100 hosts books. 99 hosts who saw a package and left cost about $60, so about $105 is left per booking. That works only because vendors and your approval queue are reached after Hold my date. If every package triggered vendor asks and an approval, one booking would mean about 100 approvals (about 33 hours at 20 minutes each) and about 800 vendor asks, and vendors would stop replying.
Track the funnel from the first party: signed up → finished intake → saw package → held date → vendors confirmed → booked, plus your minutes per held package and how often each vendor is asked and then released.
Sources: WhatsApp Business API pricing in the USA (Message Central, May 2026), Twilio WhatsApp pricing (Landbot, Aug 2026), Claude API pricing.

## Ops console and approval gates
In the MVP, packages are shown to hosts instantly from price sheets, with no approval. You approve each package once the host taps Hold my date, before any vendor is asked; everything else runs on its own and lands in your timeline.
 | 
Gate | 
You see | 
Your tap does | 
MVP | 
North Star
 | 
Package | 
A held package exactly as the host sees it, plus vendor cost, commission and fee | 
Approves it and releases the vendor asks | 
Always | 
Auto for routine bookings
 | 
First vendor asks per booking | 
Every category's ask and its ranked backups | 
Sends all asks | 
Always, one tap per booking | 
Auto
 | 
Price change requests | 
Old vs new price, contingency left | 
Accept, or skip to the next vendor | 
Always | 
Always
 | 
Free text the agent couldn't classify | 
The combined message and context | 
Reply, or tap the right outcome | 
Always | 
Always
 | 
Payouts | 
Payouts due today | 
Mark paid after sending Zelle | 
Always | 
Gone (Stripe Connect)
Also in the console: a timeline per booking (every state change, message and approval in order); an inbox; overrides (reinstate a vendor, force a state) that go through the same transition() function and are logged with you as the actor.
Removing a gate: when you've approved 20 in a row of one kind without editing anything, it graduates to auto-send.
The console by phase.
 | 
Phase | 
Console | 
Payments
 | 
Pilot | 
A shared spreadsheet: bookings, package items, money ledger, hosts, vendors, reviews and funnel, one tab each | 
None in the app; tracked by hand in the money ledger
 | 
Before launch | 
A web console on the same database as the app, with the booking board, approval queue, money ledger and inbox | 
Stripe payment wall: the $25 hold, the deposit and the T−2 balance
 | 
MVP live and after | 
The same web console, with gates removed as they prove themselves | 
Stripe in; Zelle out by hand until Stripe Connect
The spreadsheet's columns match the database tables, so pilot data imports cleanly into the web console.

## Phasing and success metrics
Each phase starts only when the one before it hits its gate. Since the Oct 27 pivot, the vendor app is part of the MVP build rather than a later phase.
 | 
Phase | 
What runs | 
Gate to move on
 | 
0. Concierge pilot | 
You run parties by hand with WhatsApp and the pilot ops spreadsheet; no payments in the app; reviews collected; vendor interviews and the first vendors recruited | 
5 parties, no day-of failures, at least 3 publishable reviews, and most hosts say they'd pay the planning fee
 | 
1. MVP build | 
Host website, vendor app v1 (onboarding, job inbox, calendar), the agent and its two roles, orchestrator, web ops console, Stripe payment wall (hold, deposit, balance), Stripe Connect payouts; no food | 
One fake party end to end with test vendor numbers
 | 
2. MVP live | 
Parties run through the system, with your approval gates | 
MVP exit criteria below, over at least 15 parties
 | 
3. North Star: native vendor app | 
Native vendor app, automatic approval for proven categories, more vendor tools | 
80% of active vendors use the app weekly
 | 
4. North Star: scale | 
Food category, auto-send gates, a second metro | 
Set at the end of phase 3

### Pilot plan
The pilot runs without payment integration, so you get feedback sooner. The ops spreadsheet is the system of record until the web console exists.
- 
Money. Default: each host pays vendors directly for their parts (each vendor's own Zelle or Venmo), and MastiPop charges nothing. You never hold other people's money, so there are no refunds or 1099s to manage. The package still shows "Your MastiPop price would be $X", and the feedback call asks whether the host would pay it. The alternative, host pays MastiPop and MastiPop pays vendors, tests the real money flow but means holding money with no buyer protection, so it needs a business bank account and records. Confirm with a lawyer and an accountant before MastiPop collects any money.
- 
Hold my date is a tap, not a payment.
- 
Tracking. Every party, package item, payment, host, vendor and review goes in the spreadsheet. The money ledger records who pays whom, how much, when it's due, and when it was received or paid.
- 
Reviews. Two days after the party, ask for a review and 1–2 photos. Get written permission with the exact words and the name to show (for example "Priya, Fremont"). Where planning was free or discounted, say so next to the review ("Pilot family; planning provided free"), as the FTC requires disclosure of that kind of connection.
- 
Funnel. Log every step from first chat to booked, even by hand, so the stress-test numbers above get replaced with real ones.
MVP exit criteria
 | 
Metric | 
Target
 | 
Package booked with no custom request beyond add-ons | 
7 of 10
 | 
Package delivered by the promised time | 
Every booking
 | 
Vendor replies within 4 daytime hours | 
80% of asks
 | 
Day-of vendor failures | 
0
 | 
Margin per party after Stripe fees | 
At least 15%
 | 
Your hours per party | 
Falling party over party
 | 
Host would book again | 
8 of 10
 | 
Referrals | 
At least 1 per 3 parties
 | 
Hosts who hold their date after seeing a package | 
Measure first; start target 1 in 5
 | 
Held packages that book | 
At least half
 | 
Your minutes per held package | 
Under 20, falling
 | 
Guests who RSVP through the invite link | 
At least half (starting target)

## Open decisions
Each of these blocks a specific screen or message; a suggested default is in brackets.
- 
Host cancellation and refunds, and what happens to vendor deposits already paid. [Full refund within 24 h of booking; after that the deposit is kept; within 7 days of the party, 50% of the total is due]
- 
Planning fee and commission. Decided (Oct 27): 10% commission from vendors (5% for vendors priced below the market average), with no separate vendor platform fee; a flat host planning fee by package size, starting at $50 under $500, $75 for $500–$999 and $100 from $1,000. Still to decide: whether the first 3 pilot parties get a lower fee, and whether bands vary by area. Vendors accept the commission in the onboarding terms.
- 
Hold my date: amount and refund rule. [$25 at launch, credited to the deposit; refunded if MastiPop can't confirm vendors or the host cancels before vendors confirm; kept if the host doesn't book within 48 hours of vendors confirming]
- 
Cakes from home bakers. Direction chosen: cake is a direct sale from the baker (home baker or bakery) to the host, not resold by MastiPop. MastiPop picks the baker, sends the brief and schedules delivery to the venue (by the baker or a courier such as Uber Eats). Still confirm with a lawyer that MastiPop collecting the cake payment on the baker's behalf doesn't count as resale; if it does, the host pays the baker directly. Still open: confirm with your bakers that they're comfortable selling directly to hosts and delivering to the venue themselves or by courier.
- 
Vendor agreement wording. 20% on booking and 80% on party day after the setup photo; their commission tier (5% or 10%); reply within 4 daytime hours; no price talk with hosts; a backup obligation; and a no-going-around clause: for hosts and guests met through a MastiPop party, the vendor doesn't share contact details or take direct bookings for 12 months, and breaking it means removal from MastiPop. Have a lawyer word this as a non-solicitation of MastiPop-introduced clients, since California voids most non-compete clauses.
- 
Who buys supplies. [The vendor, included in their price]
- 
Minimum notice for a new booking. [14 days]
- 
Look-defining categories, where swapping a vendor means asking the host again. [Decor, cake, photography]
- 
WhatsApp display name and business verification. Register "MastiPop" on the business number early; it appears on every vendor message, and verification can take days.
- 
Venue list. Build the curated list of about 30 South Bay venues, including each one's booking lead time and outside-vendor rules, before the venue help branch goes live.
- 
Pilot money flow. [Host pays vendors directly; MastiPop charges nothing] Confirm with a lawyer and an accountant before MastiPop collects any money.
- 
WhatsApp template categories. Check that every host and vendor template qualifies as utility; general nudges go by email.