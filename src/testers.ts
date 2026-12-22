// Private tester links (decisions 2026-12-22). TESTER_CODES in Vercel lists who may test the parents'
// flow on the live site before planning opens to everyone: "name:code,name:code". Each code is at
// least 16 letters, digits, - or _, and is the secret part of mastipop.com/t/{code}. Anything else in
// the list is ignored, so a typo never opens planning.
import { createHash, timingSafeEqual } from "node:crypto";

const CODE = /^[A-Za-z0-9_-]{16,64}$/;

export function testerCodes(env: Record<string, string | undefined> = process.env): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of (env.TESTER_CODES ?? "").split(",")) {
    const i = part.indexOf(":");
    if (i < 1) continue;
    const name = part.slice(0, i).trim();
    const code = part.slice(i + 1).trim();
    if (name && CODE.test(code)) out.set(code, name.slice(0, 40));
  }
  return out;
}

const digest = (s: string) => createHash("sha256").update(s).digest();

/** The tester's name for a code, or null. Compared in constant time. */
export function testerFor(code: string | undefined | null, env: Record<string, string | undefined> = process.env): string | null {
  if (!code || !CODE.test(code)) return null;
  const d = digest(code);
  let found: string | null = null;
  for (const [c, name] of testerCodes(env)) if (timingSafeEqual(digest(c), d)) found = name;
  return found;
}
