# 08 · Booked job, changes and party day

> Status: DRAFT from the vendor prototype (booked screen), the host canvas (My party), and Vision doc timers.

## Vendor: upcoming job
- Home shows an **Upcoming** card; Jobs lists every booked job.
- Job detail: date and party time, setup start, ready-by, area (full address from BOOKED), guests (kids and ages, allergies), what was booked plus add-ons.
- **The design you agreed:** final photos, theme, colours, the list "Agreed with the host", the host's note.
- Run sheet: arrive-by, ready-by, on-site needs, parking notes.
- Payout: "You receive $X: $A (20% of your price) within 24 hours of booking, $B (60%) after your setup photo on party day."
- Questions for the host go through Mia ("Ask the host"); the host's contact details are never shared.
- Class A bakers: a "Payment from the family" card with **Received** for each direct payment.

## Host: My party
- What's booked per category, with vendor **type** ("Home baker, vetted by MastiPop"), rough timings, and the agreed design photos.
- Change policy card: "Small changes are possible until {T−7} if your vendor can do them. A new date, theme or vendor usually isn't possible."
- Request a change → `change_requests`, then the vendor is asked inside the app, then the host sees the answer and any price change (from code).

## Party-week timers
T−7 details check (headcount pre-filled from RSVPs) → T−4 reminder → T−3 host pays 50% → T−1 reconfirm (10:00, reminder 15:00) and evening reminder of the party-day payment → party day: host pays 30% by 09:00, arrival check, setup photo → vendor 80% payout due → T+2 feedback. All host payments are by Zelle and recorded by hand in the alpha.

## Acceptance criteria
- Given a booked job, then the vendor sees every agreed point and the agreed photo; the host's budget and contacts are never in the payload.
- Given a change request after T−7, then the button is disabled and Mia explains why.
- Given a change with a price delta, then the host sees the delta from code and must tap Approve before it applies.
- Given no reconfirm by 18:00 on T−1, then the founder is alerted; by 20:00 the backup flow starts.
- Given a setup photo and the host's party-day payment recorded, then the photo is stored as proof, shown to the host, and the party-day payout (60% of the price) appears as due in the ledger. Without the party-day payment it shows as waiting.
- Given a booking confirmed 24 h ago and not cancelled, then each vendor's first payout (20% of their price) appears as due.
- Given a host cancellation, then the refund due follows `business-rules.md` §2, and payouts already paid aren't reversed.

## Events
`job_detail_view`, `change_request {category}`, `change_resolved {result}`, `reconfirm {on_track|problem}`, `arrived`, `setup_photo`.
