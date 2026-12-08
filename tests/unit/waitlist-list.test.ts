// Parents' waitlist in /ops: how each sign-up reads, and the CSV the founder downloads.
import { describe, expect, it } from "vitest";
import { HOST_WAITLIST_CSV_HEADERS, hostWaitlistCsvRows, hostWaitlistView, monthLabel } from "@/waitlist/list";
import type { WaitlistRow } from "@/waitlist/list";

const row = (over: Partial<WaitlistRow> = {}): WaitlistRow => ({
  id: "1",
  createdAt: new Date("2026-12-08T20:00:00Z"),
  updatedAt: new Date("2026-12-08T20:00:00Z"),
  kind: "host",
  name: "Priya",
  email: "priya@example.com",
  phone: null,
  city: "Fremont",
  cityOther: null,
  partyMonth: "2027-02",
  businessName: null,
  vendorCategories: null,
  link: null,
  source: "qr",
  utm: { src: "talk-ghc" },
  consentMarketing: true,
  ...over,
});
const when = (d: Date) => d.toISOString().slice(0, 10);

describe("monthLabel", () => {
  it.each([
    ["2027-02", "Feb 2027"],
    ["2026-12", "Dec 2026"],
    [null, null],
    ["junk", "junk"],
  ])("%s reads as %s", (m, label) => expect(monthLabel(m)).toBe(label));
});

describe("hostWaitlistView", () => {
  it("shows the typed city when the parent picked Other", () => {
    expect(hostWaitlistView(row({ city: "Other", cityOther: "Pleasanton" }), when).city).toBe("Pleasanton");
    expect(hostWaitlistView(row({ city: "Other", cityOther: null }), when).city).toBe("Other");
  });
  it("names the source in words and keeps the tags", () => {
    const v = hostWaitlistView(row(), when);
    expect(v).toMatchObject({ source: "QR code", utm: "src=talk-ghc", partyMonth: "Feb 2027", marketingOk: true });
  });
});

describe("hostWaitlistCsvRows", () => {
  it("has a header row, then one row per parent", () => {
    const csv = hostWaitlistCsvRows([row({ phone: "+14085550142" })], when);
    expect(csv[0]).toEqual(HOST_WAITLIST_CSV_HEADERS);
    expect(csv[1]).toEqual(["2026-12-08", "Priya", "priya@example.com", "+14085550142", "Fremont", "Feb 2027", "QR code", "src=talk-ghc", "Yes"]);
  });
  it("defuses cells a spreadsheet would run as a formula", () => {
    const [, r] = hostWaitlistCsvRows([row({ name: "=HYPERLINK(\"x\")", cityOther: "@evil", city: "Other" })], when);
    expect(r[1]).toBe("'=HYPERLINK(\"x\")");
    expect(r[4]).toBe("'@evil");
  });
});
