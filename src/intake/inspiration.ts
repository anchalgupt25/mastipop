// The family's own decor and cake pictures (flow 10 steps 6e/6f). Uploaded during the chat, kept in
// the private media bucket, and only ever served through the app to this family, the founder, and
// (later) the pros asked to quote on them.
import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { inspirationPhotos } from "@/db/schema";
import { PHOTO_TYPES, sniffType, type MediaStore } from "@/vendor/media";
import type { PhotoArea } from "./fields";

export const MAX_PHOTOS_PER_AREA = 6;

export interface InspirationDeps {
  db: Database;
  media: MediaStore;
  config: Config;
}

export type AddResult = { ok: true; id: string } | { ok: false; reason: string };

export async function listInspiration(db: Database, bookingId: string, area?: PhotoArea) {
  return db
    .select({ id: inspirationPhotos.id, area: inspirationPhotos.area })
    .from(inspirationPhotos)
    .where(and(eq(inspirationPhotos.bookingId, bookingId), isNull(inspirationPhotos.removedAt), ...(area ? [eq(inspirationPhotos.area, area)] : [])))
    .orderBy(asc(inspirationPhotos.createdAt));
}

export async function addInspiration(deps: InspirationDeps, bookingId: string, area: PhotoArea, bytes: Uint8Array): Promise<AddResult> {
  const max = deps.config.vendor_onboarding.photo_max_bytes;
  if (bytes.byteLength > max) return { ok: false, reason: `That picture is too big. Please try one under ${Math.floor(max / 1_000_000)} MB.` };
  const type = sniffType(bytes);
  if (!type || !(PHOTO_TYPES as readonly string[]).includes(type)) return { ok: false, reason: "Please choose a photo or screenshot (JPG, PNG, WebP or HEIC)." };
  const have = await listInspiration(deps.db, bookingId, area);
  if (have.length >= MAX_PHOTOS_PER_AREA) return { ok: false, reason: `Up to ${MAX_PHOTOS_PER_AREA} pictures, please. Remove one to add another.` };
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const [dupe] = await deps.db
    .select({ id: inspirationPhotos.id })
    .from(inspirationPhotos)
    .where(and(eq(inspirationPhotos.bookingId, bookingId), eq(inspirationPhotos.area, area), eq(inspirationPhotos.sha256, sha256), isNull(inspirationPhotos.removedAt)));
  if (dupe) return { ok: false, reason: "You've already added that picture." };
  const id = randomUUID();
  const path = `inspiration/${bookingId}/${id}`;
  await deps.media.put(path, bytes, type);
  await deps.db.insert(inspirationPhotos).values({ id, bookingId, area, storagePath: path, contentType: type, sha256 });
  return { ok: true, id };
}

export async function removeInspiration(db: Database, bookingId: string, id: string) {
  await db
    .update(inspirationPhotos)
    .set({ removedAt: new Date() })
    .where(and(eq(inspirationPhotos.id, id), eq(inspirationPhotos.bookingId, bookingId)));
}

/** Every id must be this family's live picture for that area (save_answer can't point at others'). */
export async function ownsInspiration(db: Database, bookingId: string, area: PhotoArea, ids: string[]): Promise<boolean> {
  if (!ids.length) return true;
  const rows = await db
    .select({ id: inspirationPhotos.id })
    .from(inspirationPhotos)
    .where(and(eq(inspirationPhotos.bookingId, bookingId), eq(inspirationPhotos.area, area), isNull(inspirationPhotos.removedAt), inArray(inspirationPhotos.id, ids)));
  return rows.length === new Set(ids).size;
}
