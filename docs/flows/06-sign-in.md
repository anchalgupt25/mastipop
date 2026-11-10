# 06 · Sign-in

> Status: DRAFT from the Nov 3 discussion. Rules and numbers are in `business-rules.md` §7.

## Vendors
1. "Welcome back" screen: one field, "Phone number or email". Prefilled on a known device.
2. Code sent: "I texted a 6-digit code to (408) ••• 0142." Links: Resend · Use email instead.
3. Code accepted → Home. The session lasts 60 days on the device.
4. **Deep links:** a WhatsApp alert's "View job" opens that job directly using a single-use token (24 h). An expired token falls back to step 1, then returns to the job.
5. **Step-up:** changing phone, email or payout details, or signing in on a new device after 30+ days of no activity, asks for a fresh code.

## Hosts
- No account to plan. "Save my package" and share ask for an email; booking asks for email and phone.
- Sign-in is a code sent to the email. The magic link in the "Saved package" email signs in and opens the package.

## Acceptance criteria
- A wrong code shows an inline error; the 5th wrong try locks for 15 minutes and says so.
- Codes expire after 10 minutes; resending invalidates the old code.
- A deep-link token works once; a second use asks for sign-in.
- Changing the Zelle contact without a fresh code is rejected by the API, not just hidden in the UI.
- Rate limits: at most 5 code sends per number per hour, and per IP.
- No account enumeration: the same message shows whether or not the number exists.

## Events
`signin_start {kind}`, `otp_sent {channel}`, `otp_verified`, `otp_failed`, `deeplink_open {valid}`.
