// Links are case-sensitive, but people type and phones auto-capitalise them: "MastiPop.com/Pro" from WhatsApp
// was a 404 (Dec 15, 2026). Any capitalisation of a section and its page name redirects to the lowercase page.
// Tokens and ids further along (/pro/r/<token>, /plan/r/<token>, /ops/pros/<id>) are left exactly as typed.
import { NextResponse, type NextRequest } from "next/server";

/** Top-level sections, and whether their second part is always a fixed page name (signin, profile, r, media...). */
const SECTIONS: Record<string, boolean> = {
  pro: true,
  plan: true,
  ops: true,
  waitlist: true,
  workshops: true,
  workshop: true,
  privacy: true,
  pros: true,
  vendor: true,
  i: false,
  p: false,
};

/** The lowercase path to send someone to, or null when the path is fine as it is. */
export function lowercasePath(pathname: string): string | null {
  // A full stop, comma, bracket or space copied along with the link ("mastipop.com/pro." in a message).
  const trimmed = pathname.replace(/(?:[.,;:!)'"]|%20|%22|%27)+$/i, "");
  if (trimmed === pathname && !/[A-Z]/.test(pathname)) return null;
  const parts = trimmed.split("/");
  const first = parts[1]?.toLowerCase() ?? "";
  if (!(first in SECTIONS)) return null;
  parts[1] = first;
  if (SECTIONS[first] && parts[2]) parts[2] = parts[2].toLowerCase();
  const next = parts.join("/");
  return next === pathname ? null : next;
}

export function proxy(request: NextRequest) {
  const to = lowercasePath(request.nextUrl.pathname);
  if (!to) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = to;
  return NextResponse.redirect(url, 308);
}

export const config = {
  // Pages only: never Next's own files, the API or files with an extension.
  matcher: ["/((?!_next/|api/|.*\\.[a-zA-Z0-9]+$).*)"],
};
