// Where vendor photos and permit documents are kept: the private Supabase bucket "vendor-media", or a
// local folder for development and end-to-end tests. Files are served only through the app, which
// checks who is asking first (src/app/vendor/media).
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, normalize } from "node:path";

export interface MediaStore {
  put(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(path: string): Promise<Uint8Array | null>;
  /** Deletes the files; a path that isn't there is fine. */
  remove(paths: string[]): Promise<void>;
}

export const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"] as const;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic"] as const;

const safe = (path: string) => {
  const p = normalize(path).replace(/^(\.\.(\/|\\|$))+/, "");
  if (p.startsWith("/") || p.includes("..")) throw new Error("bad media path");
  return p;
};

export class MemoryMediaStore implements MediaStore {
  files = new Map<string, Uint8Array>();
  async put(path: string, bytes: Uint8Array) {
    this.files.set(safe(path), bytes);
  }
  async get(path: string) {
    return this.files.get(safe(path)) ?? null;
  }
  async remove(paths: string[]) {
    for (const p of paths) this.files.delete(safe(p));
  }
}

export class FileMediaStore implements MediaStore {
  constructor(private root: string) {}
  async put(path: string, bytes: Uint8Array) {
    const full = join(this.root, safe(path));
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, bytes);
  }
  async get(path: string) {
    try {
      return new Uint8Array(await readFile(join(this.root, safe(path))));
    } catch {
      return null;
    }
  }
  async remove(paths: string[]) {
    for (const p of paths) await rm(join(this.root, safe(p)), { force: true });
  }
}

/** Supabase Storage over its REST API, with the server-only secret key. */
export class SupabaseMediaStore implements MediaStore {
  constructor(
    private url: string,
    private secretKey: string,
    private bucket = "vendor-media",
    private f: typeof fetch = fetch,
  ) {}
  private headers(extra: Record<string, string> = {}) {
    return { Authorization: `Bearer ${this.secretKey}`, apikey: this.secretKey, ...extra };
  }
  async put(path: string, bytes: Uint8Array, contentType: string) {
    const res = await this.f(`${this.url}/storage/v1/object/${this.bucket}/${safe(path)}`, {
      method: "POST",
      headers: this.headers({ "Content-Type": contentType, "x-upsert": "false" }),
      body: new Blob([new Uint8Array(bytes)], { type: contentType }),
    });
    if (!res.ok) throw new Error(`storage upload failed (${res.status})`);
  }
  async get(path: string) {
    const res = await this.f(`${this.url}/storage/v1/object/${this.bucket}/${safe(path)}`, { headers: this.headers() });
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) throw new Error(`storage read failed (${res.status})`);
    return new Uint8Array(await res.arrayBuffer());
  }
  async remove(paths: string[]) {
    if (!paths.length) return;
    const res = await this.f(`${this.url}/storage/v1/object/${this.bucket}`, {
      method: "DELETE",
      headers: this.headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ prefixes: paths.map(safe) }),
    });
    if (!res.ok) throw new Error(`storage delete failed (${res.status})`);
  }
}

/** MEDIA_STORE=file uses a local folder (dev and e2e); otherwise Supabase Storage, which production needs. */
export function mediaStoreFromEnv(env: Record<string, string | undefined> = process.env): MediaStore {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SECRET_KEY;
  if (env.MEDIA_STORE !== "file" && url && key) return new SupabaseMediaStore(url, key);
  if (env.NODE_ENV === "production" && env.MEDIA_STORE !== "file") throw new Error("Vendor photos need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY");
  return new FileMediaStore(env.MEDIA_DIR ?? join(process.cwd(), ".scratch", "vendor-media"));
}

/** Checks the file's first bytes, not just the name or the browser's claim. */
export function sniffType(bytes: Uint8Array): (typeof MEDIA_TYPES)[number] | null {
  const b = bytes;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  if (String.fromCharCode(...b.slice(4, 8)) === "ftyp" && /hei|mif1|msf1/.test(String.fromCharCode(...b.slice(8, 12)))) return "image/heic";
  if (String.fromCharCode(...b.slice(0, 5)) === "%PDF-") return "application/pdf";
  return null;
}
