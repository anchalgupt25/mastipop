// The /workshops confirmation email: a simple thank-you, as HTML with a plain-text version that
// says the same thing (docs/message-templates.md § workshops_signup). No names, prices or dates.
const SITE = "https://mastipop.com/workshops";

const TEXT = [
  "Thank you for joining the MastiPop Workshops list!",
  "",
  "You're on the list. We'll be in touch as soon as we're ready to launch.",
  "",
  "Questions in the meantime? Just reply to this email.",
  "",
  "The MastiPop team",
].join("\n");

const HTML = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Thanks for joining the MastiPop Workshops list</title></head>
<body style="margin:0;padding:0;background:#F6F2FF;font-family:Helvetica,Arial,sans-serif;color:#1A1626;">
<div style="display:none;max-height:0;overflow:hidden;">You're on the list. We'll be in touch as soon as we're ready to launch.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F2FF;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:16px;overflow:hidden;">
  <tr><td style="background:#120E1C;padding:22px 24px;">
    <span style="font-size:24px;font-weight:bold;color:#FBF7FF;">Masti<span style="color:#FF3D7F;">Pop</span></span>
    <span style="font-size:15px;color:#B9B0CC;margin-left:6px;">Workshops</span>
  </td></tr>
  <tr><td style="padding:30px 28px 8px;">
    <h1 style="margin:0 0 12px;font-size:26px;line-height:1.25;">Thank you for joining the MastiPop Workshops list!</h1>
    <p style="margin:0;font-size:16px;line-height:1.5;color:#4A4358;">You're on the list. We'll be in touch as soon as we're ready to launch.</p>
  </td></tr>
  <tr><td style="padding:16px 28px 28px;font-size:15px;line-height:1.5;color:#4A4358;">
    Questions in the meantime? Just reply to this email.<br><br><b style="color:#1A1626;">The MastiPop team</b>
  </td></tr>
  <tr><td align="center" style="background:#FAFAFA;padding:14px 24px;font-size:12px;color:#777777;"><a href="${SITE}" style="color:#777777;">mastipop.com/workshops</a> · Made in the Bay Area</td></tr>
</table>
</td></tr></table>
</body>
</html>
`;

export function workshopsEmail() {
  return { template: "workshops_signup", subject: "Thanks for joining the MastiPop Workshops list", body: TEXT, html: HTML };
}
