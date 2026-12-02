// Where a vendor's work can be seen (flow 05 step 2): an Instagram handle, a Facebook page or a website.
// Reading the page is slice 3; here the link is recognised and saved.
export type SourceKind = "instagram" | "facebook" | "website";

const HANDLE = /^@([A-Za-z0-9._]{2,30})$/;
const URLISH = /(?:https?:\/\/)?(?:www\.)?((?:[a-z0-9-]+\.)+[a-z]{2,})(\/[^\s]*)?/i;

export function detectSource(text: string): { kind: SourceKind; url: string } | null {
  const t = text.trim();
  const handle = t.match(HANDLE);
  if (handle) return { kind: "instagram", url: `https://www.instagram.com/${handle[1]}` };
  // A bare "@" inside a sentence isn't a handle.
  const m = t.match(URLISH);
  if (!m || /@/.test(m[0])) return null;
  const host = m[1].toLowerCase();
  const path = (m[2] ?? "").replace(/[).,!?]+$/, "");
  if (host === "instagram.com" || host.endsWith(".instagram.com")) {
    const name = path.split("/").filter(Boolean)[0];
    return name ? { kind: "instagram", url: `https://www.instagram.com/${name}` } : null;
  }
  if (["facebook.com", "fb.com", "m.facebook.com"].includes(host)) {
    const page = path.replace(/\/+$/, "");
    return page ? { kind: "facebook", url: `https://www.facebook.com${page}` } : null;
  }
  return { kind: "website", url: `https://${host}${path.replace(/\/+$/, "")}` };
}

const compact = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");

/** The handle, page name or website name in a link: "instagram.com/example.balloons" → "exampleballoons". */
export function handleOf(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    const first = u.pathname.split("/").filter(Boolean)[0] ?? "";
    if (/(^|\.)instagram\.com$|(^|\.)facebook\.com$|^fb\.com$/.test(host)) return compact(first);
    return compact(host.split(".").slice(0, -1).join(""));
  } catch {
    return "";
  }
}

/**
 * A hint for the founder's review, never a verdict: does the handle look like the name they gave?
 * True when the handle contains their business name, or any word of their names of 4+ letters.
 */
export function handleLooksLike(url: string, names: (string | null | undefined)[]): boolean {
  const h = handleOf(url);
  if (h.length < 4) return false;
  for (const n of names) {
    if (!n) continue;
    const whole = compact(n);
    if (whole.length >= 4 && (h.includes(whole) || whole.includes(h))) return true;
    if (n.split(/[\s&]+/).some((w) => compact(w).length >= 4 && h.includes(compact(w)))) return true;
  }
  return false;
}
