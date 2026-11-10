# 04 · Invites and guest RSVP

> Status: reconciled Nov 10, 2026 (Q8: invites after booking, plus invite-first for saved packages). Prototype: Guest board on the host canvas.

**Goal:** Mia drafts a themed invite; the host approves it and sends it to the guests they choose. Guests RSVP with no app or account, and the headcount feeds the booking.

## When invites unlock
- **After booking:** Mia drafts the invite automatically from the booking and asks the host to approve the design.
- **Invite-first:** a host who saved a package but hasn't booked gets the `package_checkin` email 48 h after saving (flow 03), offering to make the invite now. Invites then unlock once date, theme and a venue (tentative is fine) are set. RSVPs come in before the package is final, so Mia can size it to who's coming.
- Before either, Home shows "Invites · Unlocks when you book".

## Host: invite builder
- Pre-filled from the booking: occasion, child's name, date, time, venue area. Mia drafts the message; the host edits it.
- Card preview in the theme, 4 colour choices, a "From" line, and an RSVP-by date that can't be later than T−7.
- **Approve design** (a tap) before anything can be sent.
- **Sending:** MastiPop never messages guests who haven't agreed to hear from it, and websites can't read an iPhone's contacts. So:
  - **Send on WhatsApp / Share** opens the phone's share sheet; the host sends the link from their own WhatsApp to the contacts or groups they choose.
  - **Email it for me:** the host types guests' email addresses and MastiPop emails the invite once to each.
  - **Copy link.**
- Live RSVP list. The host can add or edit responses for guests who replied on WhatsApp.

## Guest page (`/p/{slug}`)
1. **Invite:** themed card, date, time, area ("Full address after RSVP"), RSVP-by. Buttons: Yes · Maybe · Can't make it.
2. **Form:** name, adults and kids counters, kids' allergies (or "none"), optional WhatsApp number, and "Remind me the day before" (opt-in, **unticked by default**; the prototype ticks it, change it).
3. **Going:** party page with the full address (only once the venue is booked; until then the area and "Address coming soon"), Maps and Add to calendar, a theme tip ("Wear green!"), their RSVP with Change, and a space for updates.
4. **Can't make it:** a thank-you screen.
5. "Planned with MastiPop" card below the details, linking to `/about`. It never blocks the RSVP.

## Acceptance criteria
- Given an invite link, then the page loads with no login and shows no vendor names or prices.
- Given no RSVP yet, then the full address isn't in the HTML or the API response, not just hidden.
- Given a tentative venue, then no address is in the response even after RSVP.
- Given an unapproved design, then Send, Share, Email and Copy link are disabled, and the API rejects sending.
- Given "Email it for me", then each address gets exactly one invite email and nothing else unless that guest RSVPs and opts in.
- Given a booked host, then an invite draft exists without the host having to start one.
- Given a saved, unbooked package 48 h old, then exactly one `package_checkin` email offers invite-first.
- Given an RSVP, then the booking's kids and adults totals update; after T−7, changes notify the founder instead.
- Given the RSVP-by date picker, then dates after T−7 are disabled.
- Given a guest opts in, then exactly one reminder goes out the day before; nothing else is sent to guests without a marketing opt-in.
- The slug is unguessable (≥ 128 bits) and can be rotated by the host.

## Events
`invite_drafted {before_booking}`, `invite_design_approved`, `invite_shared {channel}`, `guest_view`, `rsvp {response}`, `planned_with_click`.
