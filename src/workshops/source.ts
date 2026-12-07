// Where a /workshops visitor came from: ?src=, else utm_source, else the referring site's
// hostname, else "direct". No dependencies, so the page can use it in the browser too.
export const WORKSHOP_UTM_KEYS = ["src", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

/** Lower-case letters, digits and . _ - only, up to 60 characters; anything else becomes "-". */
export function cleanSource(raw: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return s || "direct";
}

export function workshopSource(p: { src?: string | null; utm_source?: string | null; referrer?: string | null; ownHost?: string }): string {
  const tag = (p.src ?? "").trim() || (p.utm_source ?? "").trim();
  if (tag) return cleanSource(tag);
  if (p.referrer) {
    try {
      const host = new URL(p.referrer).hostname.replace(/^www\./, "");
      // Moving between our own pages isn't a source.
      if (host && host !== (p.ownHost ?? "").replace(/^www\./, "")) return cleanSource(host);
    } catch {
      // Not a URL: ignore it.
    }
  }
  return "direct";
}
