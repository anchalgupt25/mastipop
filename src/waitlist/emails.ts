// Waitlist confirmation emails. Subjects from docs/message-templates.md.
// Plain, warm, short; no numbers, so nothing here can drift from config.

export function waitlistEmail(to: { kind: "host" | "vendor"; name: string }) {
  const first = to.name.split(/\s+/)[0];
  if (to.kind === "host") {
    return {
      template: "waitlist_host",
      subject: "You're on the MastiPop list",
      body: [
        `Hi ${first},`,
        "",
        "Thanks for joining the MastiPop waitlist. You're on the list, and we'll send your invite to try MastiPop soon.",
        "",
        "When you plan with Mia, she asks about the party and builds one package from vetted local vendors. You pay what vendors charge. No MastiPop fees for you.",
        "",
        "Know a parent planning a party? Share mastipop.com with them.",
        "",
        "Mia, from MastiPop",
      ].join("\n"),
    };
  }
  return {
    template: "waitlist_vendor",
    subject: "Thanks for your interest in MastiPop",
    body: [
      `Hi ${first},`,
      "",
      "Thanks for registering your interest in MastiPop. We'll text you when vendor sign-up opens.",
      "",
      "MastiPop sends fixed-price party jobs to vendors near you. No chasing leads, and you only take the jobs you want.",
      "",
      "Mia, from MastiPop",
    ].join("\n"),
  };
}
