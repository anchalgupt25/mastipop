// Phone numbers in international (E.164) form, e.g. +15105550100 or +919876543210, so a number
// from India and one from the US are never confused. Used for a co-decider's WhatsApp (step 12).

export const COUNTRIES: { code: string; label: string; digits: number }[] = [
  { code: "+1", label: "US or Canada (+1)", digits: 10 },
  { code: "+91", label: "India (+91)", digits: 10 },
  { code: "other", label: "Other country", digits: 0 },
];

/** The number in international form, or null if it doesn't look right for that country. */
export function intlNumber(country: string, raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (country === "other") return /^\+[1-9]\d{7,14}$/.test(raw.trim().replace(/[\s()-]/g, "")) ? `+${digits}` : null;
  const c = COUNTRIES.find((x) => x.code === country);
  if (!c) return null;
  const code = c.code.slice(1);
  // Accept the number with or without its country code typed in front ("16505550100" or "6505550100").
  const local = digits.length === c.digits + code.length && digits.startsWith(code) ? digits.slice(code.length) : digits;
  return local.length === c.digits ? `${c.code}${local}` : null;
}
