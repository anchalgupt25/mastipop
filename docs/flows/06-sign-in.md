# 06 · Sign-in

> Status: DRAFT from the Nov 3 discussion. Rules and numbers are in `business-rules.md` §7.

## Vendors
1. "Welcome back" screen: one field, "Email" ("Use the email you gave when you signed up"), while texts are off (`auth.vendor_signin_by_text: false`, Dec 22, 2026). A phone number gets "Please use your email address. Signing in by text is paused for now." With texts on, the field is "Phone number or email".
2. Code sent: "I emailed a 6-digit code to …" plus the spam hint. Links: Resend · Use a different email.
3. Code accepted → Home. The session lasts 60 days on the device. If no profile has that email: "I couldn't find a MastiPop profile with …. If you signed up with a different email, please try that one." Buttons: Try another email · Start your profile. No blank profile is made.
4. **Deep links:** a WhatsApp alert's "View job" opens that job directly using a single-use token (24 h). An expired token falls back to step 1, then returns to the job.
5. **Step-up:** changing phone, email or payout details, or signing in on a new device after 30+ days of no activity, asks for a fresh code.

## Hosts
> Updated Nov 12, 2026: email is verified just before the package is shown (see flow 02, step 13).

1. **Waitlist parents:** the "Your invite to try MastiPop" email carries a personal sign-in link. One tap signs them in and opens Mia, with name, email, city and party month already filled. The link works once and expires after 7 days; after that the parent is sent to the email-code screen with their email prefilled.
2. **Everyone else:** no account to start. They talk to Mia without signing in; the chat is saved on that device, and returning on the same device resumes it (flow 02).
3. **Optional early save (once per intake):** when occasion and date are known, Mia offers "Want me to email you a link so you can pick this up later?" with Email me · Skip. It needs only an email (no code): the link itself proves the email when tapped. Skipping is never asked again in that intake.
4. **Email gate before the package (required):** at the intake summary, "Confirm and see my package" asks: "Where should I send your package so you don't lose it?" Email → 6-digit code → the package. The anonymous chat and brief attach to that account.
5. **Booking** asks for a phone number (no code in the alpha), needed for party-day contact.
6. A host session lasts 30 days on the device. Later visits on a new device: email code, or the link in any MastiPop email.

## Acceptance criteria
- A wrong code shows an inline error; the 5th wrong try locks for 15 minutes and says so.
- Codes expire after 10 minutes. Resending does not cancel the earlier code: any unused code from the last 10 minutes works (emails arrive late), and wrong tries count across all of them (5 in all). Using one ends the others.
- A deep-link token works once; a second use asks for sign-in.
- Changing the Zelle contact without a fresh code is rejected by the API, not just hidden in the UI.
- Rate limits: at most 5 code sends per number or email per hour, counting only sends the provider accepted (a refused send never counts, and the earlier code stays valid). Per IP the limit is much looser (30 an hour, `otp_max_sends_per_hour_per_ip`), since phones on mobile data share one address. The message gives the real wait ("Please try again in 40 minutes") and the team's email.
- Emailed codes: the code screen says "Check your spam or Promotions folder for 'Your MastiPop code'". Resend waits 30 seconds (`otp_resend_cooldown_seconds`). If the email fails to send: "I couldn't send the email just now. Please try again in a minute." and an `email_send_failed` ops flag (Resend's status only).
- No account enumeration: the same message shows whether or not the number exists.

## Host acceptance criteria
- Given a waitlist parent taps their invite link within 7 days, then they're signed in and Mia opens with their waitlist details filled; a second tap or an expired link shows the email-code screen with the email prefilled.
- Given a new visitor, then they can answer every intake question before giving an email.
- Given occasion and date are saved and no email is known, then Mia offers the early save exactly once; Skip is not asked again in that intake.
- Given the host taps "Confirm and see my package" without a verified email, then the package isn't shown until the email code is verified, and the anonymous brief is attached to the account.
- Given an email that already has an account, then the same code screen shows (no account enumeration) and the new brief is added to that account.

## Events
`signin_start {kind}`, `otp_sent {channel}`, `otp_verified`, `otp_failed`, `deeplink_open {valid}`, `host_invite_link_open {valid}`, `intake_early_save {offered|accepted|skipped}`, `package_gate_shown`, `package_gate_verified`, `package_gate_abandoned`.
