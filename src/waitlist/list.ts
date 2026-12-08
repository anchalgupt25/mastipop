// The parents' waitlist as the founder sees it in /ops/waitlist: newest first, in plain words, and as a CSV.
// Only parents (kind "host"); the old pros' waitlist rows stay in the table but aren't listed.
import { desc, eq } from "drizzle-orm";
import type { Database } from "@/db";
import { waitlist } from "@/db/schema";
import { safeCell } from "@/ops/csv";

export type WaitlistRow = typeof waitlist.$inferSelect;

export async function listHostWaitlist(db: Database): Promise<WaitlistRow[]> {
  return db.select().from(waitlist).where(eq(waitlist.kind, "host")).orderBy(desc(waitlist.createdAt));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-02" → "Feb 2027". */
export function monthLabel(m: string | null): string | null {
  const hit = m?.match(/^(\d{4})-(\d{2})$/);
  if (!hit) return m;
  return `${MONTHS[Number(hit[2]) - 1] ?? hit[2]} ${hit[1]}`;
}

const SOURCE_LABEL: Record<WaitlistRow["source"], string> = { qr: "QR code", social: "Social", direct: "Direct" };

export type HostWaitlistView = {
  id: string;
  signedUpText: string;
  name: string;
  email: string;
  phone: string | null;
  city: string;
  partyMonth: string | null;
  source: string;
  utm: string;
  marketingOk: boolean;
};

export function hostWaitlistView(r: WaitlistRow, when: (d: Date) => string): HostWaitlistView {
  return {
    id: r.id,
    signedUpText: when(r.createdAt),
    name: r.name,
    email: r.email,
    phone: r.phone,
    city: r.city === "Other" ? (r.cityOther?.trim() || "Other") : (r.city ?? "Not given"),
    partyMonth: monthLabel(r.partyMonth),
    source: SOURCE_LABEL[r.source] ?? r.source,
    utm: Object.entries(r.utm ?? {})
      .map(([k, v]) => `${k}=${v}`)
      .join(" "),
    marketingOk: r.consentMarketing,
  };
}

export const HOST_WAITLIST_CSV_HEADERS = ["Signed up (Pacific)", "Name", "Email", "Mobile", "City", "Party month", "Source", "Tags", "OK to email news"];

export function hostWaitlistCsvRows(rows: WaitlistRow[], when: (d: Date) => string): string[][] {
  return [
    HOST_WAITLIST_CSV_HEADERS,
    ...rows.map((r) => {
      const v = hostWaitlistView(r, when);
      return [v.signedUpText, v.name, v.email, v.phone ?? "", v.city, v.partyMonth ?? "", v.source, v.utm, v.marketingOk ? "Yes" : "No"].map(safeCell);
    }),
  ];
}
