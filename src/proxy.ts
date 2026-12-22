// Every link works whatever its capitals: people type links and phones auto-capitalise them ("MastiPop.com/Pro"
// from WhatsApp was a 404, Dec 15, 2026). Page names redirect to lowercase; a full stop, comma, bracket or space
// copied along with a link is dropped. Codes and ids inside links (tokens, slugs, ids) keep their case exactly.
import { NextResponse, type NextRequest } from "next/server";

/** Pages with a code or id in them, one per dynamic folder in src/app (a unit test keeps this list in step).
 *  ":" marks the part that keeps its case. */
export const DYNAMIC_ROUTES: string[][] = [
  ["i", ":"],
  ["ops", "bookings", ":"],
  ["ops", "chats", "families", ":"],
  ["ops", "chats", "pros", ":"],
  ["ops", "export", ":"],
  ["ops", "media", ":"],
  ["ops", "pros", ":"],
  ["ops", "review", ":"],
  ["p", ":"],
  ["plan", "media", ":"],
  ["plan", "package", "work", ":"],
  ["plan", "r", ":"],
  ["pro", "calendar", "feed", ":"],
  ["pro", "media", ":"],
  ["pro", "quote", ":"],
  ["pro", "quote", ":", "photo", ":"],
  ["pro", "r", ":"],
  ["t", ":"],
];

/** The longest route whose fixed parts match these segments (any capitals). */
function routeFor(segs: string[]): string[] | undefined {
  let best: string[] | undefined;
  for (const r of DYNAMIC_ROUTES) {
    if (r.length > segs.length) continue;
    if (r.every((part, i) => part === ":" || part === segs[i].toLowerCase()) && (!best || r.length > best.length)) best = r;
  }
  return best;
}

/** The path to send someone to, or null when the path is fine as it is. */
export function lowercasePath(pathname: string): string | null {
  const trimmed = pathname.replace(/(?:[.,;:!)'"]|%20|%22|%27)+$/i, "");
  if (trimmed === pathname && !/[A-Z]/.test(pathname)) return null;
  const segs = trimmed.split("/").slice(1);
  const route = routeFor(segs);
  // Past a code, the rest of the link is theirs too (e.g. a file name after an id), except fixed parts the route names.
  const next = "/" + segs.map((s, i) => (route ? (route[i] === ":" || i >= route.length ? s : s.toLowerCase()) : s.toLowerCase())).join("/");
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
