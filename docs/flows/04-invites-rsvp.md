# 04 · Invites and guest RSVP

> Status: reconciled Nov 10, 2026 (Q8: invites after booking, plus invite-first for saved packages). Prototype: Guest board on the host canvas.

> **Dec 10–11 (founder):** the alpha shares by link only. MastiPop makes the themed invite; the host sends the link from their own phone (WhatsApp, text, share sheet, copy). MastiPop doesn't email or text guests, so "Email it for me", the guest's WhatsApp number and the day-before reminder are left out for now. Guests give adults and kids, allergies or diet needs, and an optional note for the family; the host sees adults and kids apart, with the notes. Built in slice 10 (`/plan/invite`, `/p/{slug}`).

> **Dec 15 (founder):** two ways to send, guest numbers recommended. (1) **Send each guest their own link:** the host adds guests' names and WhatsApp or mobile numbers; each guest gets a personal link (`/p/{slug}?g={code}`). The host taps **Send on WhatsApp** by each name: their own WhatsApp opens to that number with the message ready, so it comes from the host (or **Not on WhatsApp? Text instead**). MastiPop sees each guest's open and reply, so the host sees who hasn't answered and who to nudge. (2) **Or share one link:** copy, share sheet, WhatsApp or text to anyone or a group, as before. MastiPop still never sends the first message to a guest: WhatsApp's business rules and US texting rules need the guest's own opt-in, and a host's list isn't that. Reminders from MastiPop come later, only to guests who tick "Remind me on WhatsApp" when they reply (the WhatsApp template needs approval first).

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
- **Guests by number (recommended):** name and number (US numbers as typed; other countries with + and the country code), at most `invites.max_replies_per_invite`; a repeat number is refused. Each row shows the number and where that guest is: Not sent yet · Sent, not opened · Opened, no reply yet · Coming · Maybe · Can't make it, with a line like "3 of 8 replied · 4 waiting for a reply · 1 to send". Send is off until the design is approved. Removing a guest stops their link naming them. Personal links keep working after **Make a new link**; a personal code never opens another family's invite.
- Live RSVP list: tiles for **kids coming** and **adults coming** (yes only), maybe (with its adults and kids) and can't make it; a list of allergies and diet needs; a list of guests' notes; then the guests grouped Coming · Maybe · Can't make it. The host can add, edit or remove replies for guests who replied on WhatsApp or in person.
- **Make a new link** rotates the slug; the old link stops working, and guests who already replied keep their reply.
- Alpha drafting (Dec 11): the words come from the booking by code (headline "Aarav turns 5", message, "With love, Aarav's family", start and end from the time of day, RSVP-by T−10 capped at T−7), not a model call; Mia writing them is a later change with its own eval.

## Guest page (`/p/{slug}`)
1. **Invite:** themed card, date, time, area ("Full address after RSVP"), RSVP-by. Buttons: Yes · Maybe · Can't make it.
2. **Form:** name, adults and kids counters, "Any allergies or diet needs?" (nut allergy, eggless, Jain, or none), and "A note for the family (optional)". (WhatsApp number and "Remind me the day before" come back once texting is live; the reminder stays opt-in, unticked by default.) The guest's browser keeps a private token so they can come back and change their reply; only its hash is stored.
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
- Given an RSVP, then the host's headcount (adults and kids apart) and the My party card update. (Writing RSVPs into the booking's planned kids and adults, and telling the founder about changes after T−7, is open question R15.)
- Given the RSVP-by date picker, then dates after T−7 are disabled.
- Given a guest opts in, then exactly one reminder goes out the day before; nothing else is sent to guests without a marketing opt-in.
- The slug is unguessable (≥ 128 bits) and can be rotated by the host.
- Given a guest added by number, then Send opens `wa.me/{number}` (or `sms:`) with "Hi {first name}! {headline}. You're invited. Please RSVP here: {personal link}", and MastiPop sends nothing itself.
- Given a guest opens their personal link, then the host sees "Opened, no reply yet"; given they reply, the host sees their answer on that row, and the reply form starts with the name the host typed.
- Given a personal link opened on a second phone, then it shows and updates the same reply (no duplicate).
- Given an unapproved design, then sending to a guest is refused by the API.

## Events
`invite_drafted {before_booking}`, `invite_design_approved`, `invite_guest_added`, `invite_shared {channel, kind: personal}` (personal sends), `invite_shared {channel}`, `guest_view {kind: personal | link}`, `guest_view`, `rsvp {response}`, `planned_with_click`.
