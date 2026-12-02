// Keyed hashes for sign-in codes, links and session tokens (only hashes are stored), shared by
// host and vendor sign-in.
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production" && !process.env.VITEST) throw new Error("AUTH_SECRET must be set (32+ characters) in production");
  return "dev-only-auth-secret-not-for-production-use";
}

export const hmac = (value: string) => createHmac("sha256", secret()).update(value).digest("hex");

export function sameHash(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export const newToken = () => randomBytes(32).toString("base64url");

export const newCode = (digits: number) => String(randomInt(0, 10 ** digits)).padStart(digits, "0");
