// The /workshops confirmation email: HTML with a plain-text version that says the same thing
// (docs/message-templates.md § workshops_signup). No names, prices or dates, so nothing can drift.
const SITE = "https://mastipop.com/workshops";

const TEXT = [
  "You're in! 🎉",
  "",
  "Thanks for joining MastiPop Workshops early access. We'll email you when you can set up your first class: a booking page, WhatsApp flyer and Instagram Reel, ready in 2 minutes.",
  "",
  "Free to start. No followers needed: we tell MastiPop families about your class.",
  "",
  "Want to help shape it? Just reply and tell us what you teach.",
  "",
  `Know someone talented? Send them ${SITE}`,
  "",
  "Talk soon,",
  "The MastiPop team",
].join("\n");

const HTML = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>You're in: MastiPop Workshops early access</title></head>
<body style="margin:0;padding:0;background:#F6F2FF;font-family:Helvetica,Arial,sans-serif;color:#1A1626;">
<div style="display:none;max-height:0;overflow:hidden;">We'll email you when you can set up your first class.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F2FF;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:16px;overflow:hidden;">
  <tr><td style="background:#120E1C;padding:22px 24px;">
    <span style="font-size:24px;font-weight:bold;color:#FBF7FF;">Masti<span style="color:#FF3D7F;">Pop</span></span>
    <span style="font-size:15px;color:#B9B0CC;margin-left:6px;">Workshops</span>
  </td></tr>
  <tr><td style="padding:30px 28px 6px;">
    <h1 style="margin:0 0 10px;font-size:28px;line-height:1.2;">You're in! 🎉</h1>
    <p style="margin:0;font-size:16px;line-height:1.5;color:#4A4358;">Thanks for joining MastiPop Workshops early access. We'll email you when you can set up your first class: a <b style="color:#1A1626;">booking page, WhatsApp flyer and Instagram Reel</b>, ready in 2 minutes.</p>
  </td></tr>
  <tr><td style="padding:18px 28px 0;">
    <span style="display:inline-block;background:#FFF1C2;color:#1A1626;font-size:14px;font-weight:bold;padding:8px 14px;border-radius:20px;">Free to start. No followers needed: we tell MastiPop families about your class.</span>
  </td></tr>
  <tr><td style="padding:18px 28px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F2FF;border-radius:12px;"><tr><td style="padding:14px 16px;font-size:15px;line-height:1.5;">
      <b>Want to help shape it?</b> Just reply and tell us what you teach.
    </td></tr></table>
  </td></tr>
  <tr><td style="padding:22px 28px 8px;">
    <p style="margin:0 0 12px;font-size:14px;color:#4A4358;">Know someone talented?</p>
    <a href="${SITE}" style="display:inline-block;background:#D1185C;color:#FFFFFF;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 24px;border-radius:12px;">Share MastiPop Workshops</a>
  </td></tr>
  <tr><td style="padding:22px 28px 28px;font-size:15px;">Talk soon,<br><b>The MastiPop team</b></td></tr>
  <tr><td align="center" style="background:#FAFAFA;padding:14px 24px;font-size:12px;color:#777777;"><a href="${SITE}" style="color:#777777;">mastipop.com/workshops</a> · Made in the Bay Area</td></tr>
</table>
</td></tr></table>
</body>
</html>
`;

export function workshopsEmail() {
  return { template: "workshops_signup", subject: "You're in: MastiPop Workshops early access", body: TEXT, html: HTML };
}
