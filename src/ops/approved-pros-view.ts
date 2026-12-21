// Pure helpers for the approved-pros list (no database), so the /ops page can group and search in
// the browser. See approved-pros.ts for the query.

/** Category order and words, as on the pro's own sign-up. */
export const SERVICE_ORDER = ["decor", "cake", "activity", "photography", "return_gift", "rental", "makeup", "hair"] as const;
export const SERVICE_LABEL: Record<string, string> = {
  decor: "Decor",
  cake: "Cake",
  activity: "Activities",
  photography: "Photos",
  return_gift: "Return gifts",
  rental: "Rentals",
  makeup: "Makeup",
  hair: "Hair",
};

export interface ApprovedProRow {
  vendorId: string;
  serviceId: string;
  category: string;
  name: string;
  contactName: string | null;
  email: string | null;
  areas: string;
  level: string | null;
  tags: string[];
  prices: number;
  /** "app" = signed up in the pro app; "ops" = added by the founder in /ops (has a Vendor ID). */
  joined: "app" | "ops";
  sheetId: string | null;
  approvedAt: Date | null;
  sample: boolean;
}

export interface ApprovedGroup<R = ApprovedProRow> {
  category: string;
  label: string;
  pros: R[];
}

/** Rows grouped by category, in sign-up order; within a category, by level (Premium first), then name. */
export function groupByCategory<R extends Pick<ApprovedProRow, "category" | "level" | "name">>(rows: R[]): ApprovedGroup<R>[] {
  const rank: Record<string, number> = { premium: 0, standard: 1, budget: 2, trial: 3 };
  return SERVICE_ORDER.map((category) => ({
    category,
    label: SERVICE_LABEL[category],
    pros: rows
      .filter((r) => r.category === category)
      .sort((a, b) => (rank[a.level ?? ""] ?? 4) - (rank[b.level ?? ""] ?? 4) || a.name.localeCompare(b.name)),
  })).filter((g) => g.pros.length > 0);
}

/** Search by pro name, contact name, email or tag word, case ignored. */
export function matchesPro(r: Pick<ApprovedProRow, "name" | "contactName" | "email" | "areas" | "tags">, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [r.name, r.contactName ?? "", r.email ?? "", r.areas, ...r.tags.map((t) => t.slice(t.indexOf(":") + 1))].some((x) => x.toLowerCase().includes(q));
}
