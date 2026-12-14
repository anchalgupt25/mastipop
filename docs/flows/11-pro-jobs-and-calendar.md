# Flow 11: My jobs and Calendar (pro app)

**Surface:** pro app (`/pro/jobs`, `/pro/calendar`). **Phase:** A2. **Founder request:** Dec 14, 2026 ("they should be able to see … orders details and status etc. calendar which they link with Google cal if they like … so MastiPop knows before hand if they're available").

## Goal

A pro sees every party they're on and where it stands, and tells MastiPop which days they can't work: by tapping days, by connecting Google Calendar, or both. Code uses those days so pros aren't asked about parties they can't do (business-rules §1.4 rule 8). Pros can also put their MastiPop jobs on their own calendar with a private link.

## Header

Every pro page has the same four links: **Chat with Mia · My profile · My jobs · Calendar**.

## My jobs (`/pro/jobs`)

- **Coming up**, soonest first, then **Done and cancelled**, newest first.
- Each job shows: the date and part of the day, a status badge with one line, the occasion and **city**, what they bring, kids, theme, and **You get $X** (their offer; "paid by the family" for Class A bakers).
- Never shown (hard rule 5): the family's name, phone, email or budget, the host line price, or the address. Bookings keep only the zip, so the city is all there is before the booked-job view in flow 08.

| Job state | Badge | Line |
|---|---|---|
| SOURCING | Asked | The MastiPop team will check this date with you. |
| HELD | You said yes | We're holding it while the family books. Keep the date free. |
| BOOKED | Booked | The family has booked. It's on. |
| ARRIVED | Today | Have a lovely party. |
| DONE | Done | Your payment is on its way. (Paid by the family: "Done. The family pays you directly.") |
| PAID | Paid | Paid. Thank you. |
| CANCELLED | Cancelled | This party isn't going ahead with you. |

## Calendar (`/pro/calendar`)

- `months_shown` months from today (config `pro_calendar`), a 7-day grid per month, every day a 44 px button. Marks: **you marked busy** (red dot; all-day busy is shaded), **busy in Google Calendar** (blue dot) and **MastiPop job** (green dot). Each button's spoken name says the same in words, so the dots aren't the only cue.
- Tap a day to see what's on it and pick **Morning · Afternoon · Evening**, then **Save**, **Busy all day** or **I'm free**. Past days can't be picked; you can mark days up to `horizon_days` ahead.
- Parties are morning, afternoon or evening (`day_parts` in config). A pro busy in a part isn't picked for a party then; a party with no time of day yet is blocked only by an all-day busy day.

### Connect Google Calendar

- **Connect Google Calendar** opens Google's own consent screen. The only permission asked is `calendar.freebusy`: MastiPop sees busy or free times, never event names, places or guests.
- On return, the busy times for the next `horizon_days` become busy parts of days: a part is busy when at least `min_busy_minutes` of it is busy in Google. The calendar is read again every `sync_every_hours` (a `calendar_sync` timer) and on **Check Google now**.
- Each read replaces Google's days, so a cancelled event frees the day. The pro's own taps are kept apart and never overwritten.
- Only the refresh token is kept, encrypted (AES-256-GCM, key `CALENDAR_TOKEN_KEY`). If the pro removes MastiPop's access in their Google account, the next read drops the link and Google's days, and the screen asks them to connect again.
- **Disconnect** asks Google to revoke the access and deletes the token and Google's days.
- Until the founder sets the Google keys (setup-accounts §15), the section says "coming soon" and the pro marks days by tapping.

### Add your MastiPop jobs to your calendar

- **Make my link** creates a private feed address (`/pro/calendar/feed/<token>.ics`). It's shown once, with **Copy link**, **Add to Google Calendar** and **Add to Apple Calendar**. Only the link's hash is stored.
- The feed holds jobs that keep the pro's date: asked and held jobs are marked tentative, booked ones confirmed. Each event has the part of the day as its time, the city, what they bring, kids, theme and their pay, with a link to My jobs. It never includes the family.
- **Make a new link** stops the old one; **Stop the link** stops it outright. Removed pros' links stop.

## Acceptance criteria (tests)

1. A pro marks a day's afternoon busy; it's saved as their own (`source = app`), and the package builder treats them as busy for an afternoon party that day but not a morning one (integration, e2e).
2. All-day busy blocks a party with no time of day; a part doesn't (unit, integration).
3. Past days and unknown parts are refused (unit, integration).
4. Google busy times become busy parts using `min_busy_minutes` in Los Angeles time, across daylight saving (unit).
5. Connect keeps only an encrypted refresh token, asks for `calendar.freebusy` only, and refuses when Google didn't grant it (unit, integration).
6. A later read replaces Google's days and leaves the pro's own taps (integration).
7. Revoked access drops the link and Google's days; other errors are kept and retried (integration).
8. Disconnect revokes at Google and deletes the token and Google's days (integration).
9. The daily timer reads again and books the next read (integration).
10. My jobs lists only this pro's jobs, with status, city and pay; no budget, host line or contact (integration, e2e).
11. The feed works with its link, a new link ends the old one, Stop ends it, and removed pros get nothing; events are tentative or confirmed as above and carry no family details (unit, integration, e2e).
12. Signed out, My jobs and Calendar ask to sign in, and Connect sends them to sign in (e2e).
13. 360–390 px: no sideways scroll, 44 px targets, no serious axe issues (e2e).

## Events

Not yet logged to PostHog: `pro_calendar_day_marked`, `pro_google_connected`, `pro_google_disconnected` and `pro_feed_made` are open in R20.

## Edge cases

- A pro already asked or booked who then marks that day busy: the job stays; the founder sees it on the job (open question R20).
- Google not answering: the last busy days stay, the error is kept and the timer tries again the next day.
- A Google calendar other than the main one: only the primary calendar is read in the alpha.
