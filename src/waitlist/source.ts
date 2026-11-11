// Where a visitor came from, worked out from the link they used. No dependencies,
// so the page can use it without loading the form library.
export type Source = "qr" | "social" | "direct";

export const UTM_KEYS = ["src", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
const SOCIAL = /^(ig|insta|instagram|fb|facebook|wa|whatsapp|social|tiktok|youtube|yt)\b/i;

/** QR codes at talks use ?src=talk-… or qr-…; social links use ig/fb/wa or utm_medium=social. */
export function detectSource(p: Partial<Record<(typeof UTM_KEYS)[number], string>>): Source {
  if (p.utm_medium?.toLowerCase() === "social" || SOCIAL.test(p.utm_source ?? "") || SOCIAL.test(p.src ?? "")) return "social";
  if (p.src) return "qr";
  return "direct";
}
