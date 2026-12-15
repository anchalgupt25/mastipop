# 03 · Package, hold and booking

> Status: reconciled Nov 10, 2026 (no host fee, flat commission, 20/50/30 payments by Zelle, Class A cake paid direct). Prototype: host canvas, package and booked screens; this doc wins where they differ.

**Goal:** Show one draft package the host doesn't want to leave because it plainly matches what they asked for and is fairly priced, let them tune it, hold the date, and book once vendors confirm.

> **Dec 13:** for decor and cake, [flow 10 · Quotes first](10-quotes-first.md) changes how the package is made: pros quote on the family's pictures first, decor comes in two sizes, and photography is offered as an add-on. Flow 10 wins where they differ.

## Package screen
- **Founder review first** (Dec 10, business-rules §1.4 rule 13): after the email gate, Mia says she's picked the pros and the team is checking them, and the chat card reads "Your package is on its way" with a "Where's my package?" link. `/plan/package` shows "Your package is on its way… We'll email it to you at {email} by {time}" (48 h), with no prices, until the founder approves; then a `package_ready` email links straight to the package. The party flag reads "Package · Team checking".
- An area with no pro yet (rule 12) shows "We're finding you a {decorator}. We'll add their price before you book." with no price.
- Header: "Made for {child}" and a status line. Before a hold: "Prices good until {date}. Dates confirmed when you hold." After vendors confirm: "Your vendors are holding {date} until {time}."
- Per category: real vendor photos, what's included, and a **reason from the brief** ("From the photo you picked", "Eggless, as you asked", "You said the magician is a must").
- Must-haves are marked as such; nothing the host said they don't want appears.
- Activities picked in place with price differences (games host, face painting, balloon twisting, glitter tattoos, magician, combo).
- Makeup and hair (step 6d): one line per service, priced per person for the number the host gave, no travel fee, labelled "Makeup artist" or "Hair stylist" with "At their place in {city}, before the party. You'll get the address once you book." After booking, My party shows the pro's name and parlor address; Mia confirms the time with the pro.
- Return gifts: the host's chosen style and per-gift range, plus one cheaper and one more special option; or "I'll buy them" (removes the cost and shows shopping links). Line shows "Return-gift maker, vetted by MastiPop" and "Delivered to your venue ~{time}"; made, packed per kid and delivered by the vendor, never by MastiPop's team.
- Cake from a Class A baker is labelled "Home baker, vetted by MastiPop. Paid directly to your baker."
- Add-on switches; each tap updates the total at once.
- Budget bar: total vs the host's budget, and whether it was firm or flexible.
- ~~Fee line "MastiPop fee: $0" and the promise "You pay what pros charge. No MastiPop fees for you."~~ **(principal model, 2026-12-14)** No fee line. Under the total: **"One price for your whole party. Every pro is vetted by MastiPop, and nothing is added at checkout."** Line prices are MastiPop's prices (business-rules §1.4 rules 16–18); no pro's name, details or price is shown.
- "Want something different? Ask Mia": changes already on a vendor's price sheet update at once; anything else goes to the founder.
- "Mia takes care of all of it" checklist.
- Share for a thumbs-up (decision-maker gets a link).
- Leaving opens a sheet: "Keep looking" · "Email me my package" (the email is already verified at the package gate, flow 02 step 13).
- **Hold my date** button (alpha: a tap). Below it: the promise line, "I'll confirm your vendors by {promised_at}." Hold is allowed with a tentative venue.

## After Hold my date
1. Booking → HELD. Founder sees it in the package approval queue (flow 09).
2. Founder approves → SOURCING. Vendor requests go out per category, in parallel (flow 07).
3. Host sees progress: "2 of 3 vendors confirmed".
4. All jobs HELD and photo checks AGREED → CONFIRMED. Host gets "Your vendors are ready. Book by {time}" (48 h).
5. **Book** (alpha): needs a booked venue (if it's still tentative, Mia asks for the address first). The host taps Book and sees the payment plan and Zelle instructions: **20% now**, 50% on {T−3}, 30% on the morning of the party, plus the cancellation rules (`business-rules.md` §2). The founder records the deposit → BOOKED. Vendors get `booked`.
6. If a Class A baker is in the package, the host then sees **Pay your baker** (display name, amount, Zelle details), taps **I've paid**, and the baker taps **Received**.

## Saved but not booked
48 h after the package is first shown with no hold, the host gets the `package_checkin` email: the package will look great for the party, and if they're ready, Mia can make the invite now so they know who's coming and can finalise the package around it (invite-first, flow 04).

## Acceptance criteria
- Given a brief, then the package total equals the sum of line prices plus the planning fee from config ($0 while the fee is off), with every number from `package_snapshots`, never from model text.
- Given any package line, then its host price is at least the pro's quote and, for a quoted area, no more than the family's agreed price (rounded up to the dollar), and no line's quote is above the pro's recorded public price without the founder's OK.
- Given the package screen, then "One price for your whole party. Every pro is vetted by MastiPop, and nothing is added at checkout." is shown, and neither "You pay what pros charge", "No MastiPop fees" nor a fee line is shown.
- Given must-haves and no-gos in the brief, then every must-have is in the package and no no-go is.
- Given an add-on toggle, then the total updates immediately, and a new snapshot version is saved.
- Given the host's total goes over budget, then the budget bar turns to its warning state, and Mia offers the cheapest downgrade; a firm budget is never exceeded by the builder.
- Given prices older than 7 days, when the host opens the package, then prices refresh and the host is told what changed.
- Given Hold my date, then no vendor is contacted until the founder approves.
- Given a tentative venue, then Hold works and Book asks for the booked venue first.
- Given every vendor confirmed and no booking in 48 h, then holds are released, vendors get `hold_released`, and the booking is EXPIRED.
- Given Book, then payments `deposit`, `pre_party` and `party_day` are created as `due` with amounts that add up exactly to the total collected by MastiPop.
- Given a Class A cake, then its amount is excluded from what MastiPop collects, and the cake job is confirmed only after both the host's "I've paid" and the baker's "Received".
- Given a booked host, then My party shows vendor **types**, not names, with rough timings; the only vendor detail on the host side is a Class A baker's Pay your baker screen.
- "Email me my package" sends an email with a sign-in link back to the package; 48 h after the package is first shown with no hold, `package_checkin` is sent once.

## Events
`package_view`, `addon_toggle`, `ask_mia_change`, `save_package`, `package_checkin_sent`, `hold_tap`, `vendors_confirmed`, `book_tap`, `direct_payment_confirmed {by}`, `package_leave_sheet {choice}`.
