# 01 · Waitlist site (mastipop.com)

> Status: reconciled Nov 10, 2026. Domain: mastipop.com is primary (Q3). Forms follow this doc, not the prototype (Q17).

**Starting point:** `docs/prototypes/standalone/waitlist.html` (built Nov 9). Port its copy and look into the Next.js app, then add what's below that it doesn't have yet. Changes from the prototype:
- **No emoji** anywhere on the site.
- The animated example chat stays (it informs and attracts), but shows only what MastiPop offers: replace the "Pizza and chaat for 40" line with theme return gifts. Keep its "Example" label.
- How it works, step 3: replace "Pay a small deposit" with "Book with a 20% deposit, send invites and track RSVPs. Mia handles the rest."
- Mia's avatar is **marigold** (Q9); pink stays the host accent.
- Vendor chips: drop "Food & catering"; "Rentals & venue" becomes "Rentals". Added Nov 12: "Party games" and "Crafts & workshops" (slime, plush toys, colouring books), matching the host activity list. Full list: Balloons & decor · Cakes & desserts · Kids' activities · Party games · Crafts & workshops · Entertainers · Face painting & henna · Photo & video · Return gifts · Rentals.
- The example job card's buttons read "Not available · Accept", matching the vendor app.

**Nov 19 change: two pages.** Parents and pros each get their own page, so nobody has to work out which form is theirs.
- `mastipop.com` is for parents only: the parents' form, with no pro tab. The "I'm a party pro" button, the pros band and a footer link go to `/pros`. Old `#pro` and `#vendor` links forward to `/pros`.
- `mastipop.com/pros` is for pros: hero "Party jobs that come to you. At your prices.", the example job card, How it works (set up your profile, get job offers, do the party and get paid), the commission and payout timing read from config, the pro form, and an FAQ. Send pros this link.
- Nov 20: the pros page talks about parties all around the Bay Area (kids' birthdays, bridal and baby showers, corporate events and more), so pros see new work, not more of the inquiries they already get. It has its own link preview. The parents' page stays on kids' birthdays and baby showers.
- Nov 20: the fee isn't in the banner. It reads "Free to join. No lead fees, no subscriptions. Every offer shows exactly what you take home." The percentage (from config) is in the FAQ "What does it cost to join?", and Mia states it again in the terms before **I agree**.

**Dec 6 change: one space per audience.** Supersedes the Nov 19 two-page split where they differ.
- `mastipop.com` (`/`) is a home page for parents planning a kid's birthday or baby shower: hero, the example chat, How it works, the promise, a closing call to action and the FAQ. No form on it. One main button: "Join the waitlist" → `/waitlist` while planning is off on the live site; "Plan my party" → `/plan` once `HOST_PLANNING=open`. The button keeps `?src=` and `utm_` tags. The only pro link is "Are you a party pro?" in the footer, to `/pro`.
- `mastipop.com/waitlist` is the parents' form (below), with a short intro. Nothing for pros.
- The pros' waitlist is gone. Pro sign-up is live at `/pro`, and `/pros` redirects there (outreach messages used both links). The pros' link preview moved to `/pro`.
- Old links: `/#host` and `/#join` → `/waitlist`; `/#pro` and `/#vendor` → `/pro`.
- Dec 7: the home page ends with "Also on MastiPop" (after the FAQ): Teach a class → `/workshops`, Do parties for a living? → `/pro`; the footer links both. `/workshop` redirects to `/workshops`.
- Events: `waitlist_cta_click {kind: host, to}` on the home button; `waitlist_view` and `waitlist_submit` on `/waitlist`.

**Goal:** Capture interest from parents (a free invite to try MastiPop) and vendors (contacted when sign-up opens). It's promoted with QR codes at talks, so it has to load fast on a phone and look well designed and legitimate, not loud or cheap.

## Page
1. **Hero:** logo, one line on what MastiPop does, and two buttons: "I'm planning a party" · "I'm a party pro" (links to `#pro`; old `#vendor` links still open the same form).
   - Suggested line: "Kids' parties, planned for you. Tell Mia what you want; she builds one package from vetted local pros."
2. **How it works**, 3 steps: Tell Mia about the party → See one package and price → MastiPop handles every pro.
3. **Our promise**, one line under How it works: ~~"You pay what pros charge. No MastiPop fees for you."~~ **(principal model, 2026-12-14)** "One price for your whole party. Every pro is vetted by MastiPop, and nothing is added at checkout."
4. **For MastiPop Pros**, one short block: "Fixed-price party jobs near you. No chasing leads, and you only take the jobs you want."
5. **Founder note** (optional): a South Bay parent building this for families like hers. Builds trust.
6. **Footer:** privacy, contact email, Instagram.

## Forms (bottom sheet or inline)
| Parent | Vendor |
|---|---|
| Name, email, city (chips: Fremont, San Jose, Milpitas, Sunnyvale, Other), party month (optional: Month and Year dropdowns, this month or later), "Send me updates" (ticked by default; the parent can untick it) | Name, business name (optional), email, phone, what you do (chips), Instagram or website (optional) |
| Thank you: "You're on the list. We'll send your invite to try MastiPop." | Thank you: "Thanks! We'll text you when sign-up for MastiPop Pros opens." |

## Acceptance criteria
- Given the page, then it contains no emoji and no food or venue offer.
- Given a phone at 360 px, when the page loads on 4G, then Largest Contentful Paint is ≤ 2.5 s and there's no layout shift above 0.1. Measured on real visitors by Vercel Speed Insights (75th percentile LCP ≤ 2.5 s); the lab Lighthouse check in CI fails on layout shift and accessibility, and warns on LCP.
- Given a QR link with `?src=talk-ghc`, when someone joins, then `waitlist.source` and `utm` are saved. Rules: `src` starting talk-/qr- (or any other `src`) → `qr`; `src` or `utm_source` starting ig/insta/fb/wa/social, or `utm_medium=social` → `social`; otherwise `direct`.
- Given an email already on the list, when someone submits again, then no duplicate row is created and the same thank-you shows.
- Given an invalid email, then an inline error shows and nothing is saved.
- Given a submission, then a confirmation email is sent (sandboxed outside production).
- The page has a real `<title>`, meta description, Open Graph image and FAQ structured data, for search and AI answers.
- No cookies beyond analytics, and analytics respects Do Not Track.

## Events
`waitlist_view`, `waitlist_cta_click {kind}`, `waitlist_submit {kind, source}`.
