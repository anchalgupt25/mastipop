// Waitlist confirmation emails: the founder's HTML designs (docs/email-templates/) with a
// plain-text version that says the same thing. Subjects from docs/message-templates.md.
// No prices or dates, so nothing here can drift from config.
import { WAITLIST_HOST_HTML, WAITLIST_VENDOR_HTML } from "./email-templates";

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function fill(html: string, firstName: string): string {
  return html.replaceAll("{{first_name}}", escapeHtml(firstName));
}

export function waitlistEmail(to: { kind: "host" | "vendor"; name: string }) {
  const first = to.name.trim().split(/\s+/)[0] || "there";
  if (to.kind === "host") {
    return {
      template: "waitlist_host",
      subject: "You're in! You'll be first to try MastiPop 🎈",
      html: fill(WAITLIST_HOST_HTML, first),
      body: [
        `Hi ${first}, you're in! 🎉`,
        "",
        "You'll be first to hear when our pilot goes live, with a free invite to plan your party.",
        "",
        "How it works: tell Mia about your party → get one package from vetted local pros → enjoy the party.",
        "",
        "One price for your whole party. Every pro is vetted by MastiPop, and nothing is added at checkout.",
        "",
        "Party coming up? Just reply with the date.",
        "",
        "Know a parent planning a party? Share mastipop.com with them.",
        "",
        "Talk soon,",
        "Mia, from MastiPop",
      ].join("\n"),
    };
  }
  return {
    template: "waitlist_vendor",
    subject: "You're on the list, and first in line when MastiPop opens",
    html: fill(WAITLIST_VENDOR_HTML, first),
    body: [
      `Hi ${first}, welcome aboard! 🙌`,
      "",
      "You're first in line for party jobs across the Bay Area. We'll reach out to get you set up.",
      "",
      "What you get: jobs with the theme, photos and date already worked out · less back-and-forth · confirmed bookings on your calendar.",
      "",
      "Get a head start: reply with your Instagram or website, and a rate card if you have one.",
      "",
      "Excited to work together,",
      "Mia, from MastiPop",
    ].join("\n"),
  };
}
