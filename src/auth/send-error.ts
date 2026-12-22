// The words a pro reads when a sign-in or sign-up code can't go out (flow 06). Kept apart from the
// server actions so it can be unit tested. Same words whether or not an account exists (no enumeration).
import { CONTACT_EMAIL } from "@/site";
import type { VendorSendResult } from "./vendor";

/** What the pro reads when a code can't go out. Same words whether or not an account exists. */
export function sendErrorText(
  r: Exclude<VendorSendResult, { status: "sent" }>,
  where: "signin" | "signup",
): string {
  switch (r.status) {
    case "invalid_destination":
      return where === "signin"
        ? "Please enter a mobile number or an email address."
        : "That doesn't look right. Please check it and try again.";
    case "rate_limited":
      return `That's a lot of codes in a short time. Please try again in ${r.minutes} ${r.minutes === 1 ? "minute" : "minutes"}. If you need help sooner, email us at ${CONTACT_EMAIL}.`;
    case "locked":
      return `Too many tries. Please wait ${r.minutes} minutes and try again.`;
    case "send_failed":
      if (r.channel === "email")
        return "I couldn't send the email just now. Please try again in a minute.";
      return where === "signin"
        ? "I couldn't send a text to that number just now. Please try your email instead, or try again in a few minutes."
        : "I couldn't send a text to that number just now. Please check it and try again in a few minutes. The MastiPop team has been told.";
  }
}
