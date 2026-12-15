// The pilot rate-card workbook (Vendors and Options tabs) as CSV: read, checked, and written back
// unchanged (slice 7a: "CSV import round-trips"). Rows follow the sheet's own example rows.
import { describe, expect, it } from "vitest";
import { config } from "@/config";
import { parseCsv, toCsv } from "@/ops/csv";
import {
  OPTION_COLUMNS,
  VENDOR_COLUMNS,
  dollarsToCents,
  parseAreas,
  parseTravel,
  readOptionsCsv,
  readVendorsCsv,
  specialtiesFrom,
  writeOptionsCsv,
  writeVendorsCsv,
} from "@/ops/rate-card-sheet";

const vendorsCsv = (...rows: string[][]) => toCsv([[...VENDOR_COLUMNS], ...rows]);
const optionsCsv = (...rows: string[][]) => toCsv([[...OPTION_COLUMNS], ...rows]);
const pro = (over: Partial<Record<(typeof VENDOR_COLUMNS)[number], string>> = {}) =>
  VENDOR_COLUMNS.map(
    (c) =>
      ({
        "Vendor ID": "V03",
        "Business name": "Petal Party Decor",
        "Contact name": "Asha",
        "Phone (with country code)": "+1 408 555 0103",
        Email: "Asha@Example.com",
        "Instagram or website": "instagram.com/petalparty",
        "Main category": "Balloons & decor",
        "Areas served (cities or ZIPs)": "Fremont, Milpitas, San Jose",
        "Travel or delivery fee": "Free in Fremont, $20 outside",
        "Usual lead time (days)": "7",
        "Baker permit": "Not a baker",
        "Open to custom or themed work?": "Yes",
        "Rate card link": "",
        Notes: "",
        ...over,
      })[c] ?? "",
  );
const option = (over: Partial<Record<(typeof OPTION_COLUMNS)[number], string>> = {}) =>
  OPTION_COLUMNS.map(
    (c) =>
      ({
        "Vendor ID": "V03",
        Category: "Balloons & decor",
        "Option name": "Balloon arch + backdrop",
        Tier: "Standard",
        "What's included": "Full balloon arch, fabric backdrop, name sign",
        "Good for (kids or servings, up to)": "40",
        "Price rule": "Flat",
        "Public price ($)": "350",
        "Can match a theme?": "Yes",
        "Photo 1 link": "drive.google.com/x1",
        "OK to show photos to parents?": "Yes",
        ...over,
      })[c] ?? "",
  );

describe("CSV", () => {
  it("reads quotes, commas and line breaks inside quotes, and a byte-order mark", () => {
    expect(parseCsv('﻿a,"b, c","say ""hi""","two\nlines"\r\n1,2,3,4\r\n')).toEqual([
      ["a", "b, c", 'say "hi"', "two\nlines"],
      ["1", "2", "3", "4"],
    ]);
  });
  it("writes what it reads", () => {
    const rows = [["x", "a,b", 'q"q', "l\nm", ""]];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});

describe("reading cells", () => {
  it.each([
    ["$1,200", 120000],
    ["180", 18000],
    ["12.50", 1250],
    ["", null],
  ])("%s is %s cents", (v, c) => expect(dollarsToCents(v)).toBe(c));
  it("a price in words is not a price", () => expect(dollarsToCents("about 300")).toBeNaN());

  it.each([
    ["Fremont, Milpitas, San Jose", ["Fremont", "Milpitas", "San Jose"], null, []],
    ["94536–94539, 95035", ["Fremont", "Milpitas"], null, []],
    ["Within 20 miles of Fremont", [], 20, []],
    ["Bay Area", [], 40, []],
    ["Fremont, Gilroy", ["Fremont"], null, ["Gilroy"]],
  ])("areas %s", (v, cities, miles, unknown) => expect(parseAreas(v)).toEqual({ cities, miles, unknown }));

  it.each([
    ["Free within 15 miles", { note: "Free within 15 miles", free_miles: 15 }],
    ["$15 delivery", { note: "$15 delivery", fee_outside_cents: 1500 }],
    ["Free in Fremont, $20 outside", { note: "Free in Fremont, $20 outside", free_cities: ["Fremont"], fee_outside_cents: 2000 }],
    ["", null],
  ])("travel %s", (v, rule) => expect(parseTravel(v)).toEqual(rule));

  it.each([
    ["Kids' activities", "Slime station", "", ["slime"]],
    ["Face painting & henna", "Face painting, 2 hours", "", ["face_painting"]],
    ["Cakes & desserts", "Two-tier theme cake", "eggless on request", ["theme_cakes", "eggless"]],
    ["Party games", "Games host", "", ["party_games"]],
    ["Balloons & decor", "Backdrop and cake table", "", ["backdrops", "cake_table"]],
    ["Rentals", "Tables and chairs", "", ["tables_chairs"]],
  ])("%s: %s → %s", (cat, name, inc, ids) => expect(specialtiesFrom(cat, name, inc).sort()).toEqual([...ids].sort()));
});

describe("the Vendors tab", () => {
  it("reads a pro, normalising phone and email and placing their areas", () => {
    const r = readVendorsCsv(vendorsCsv(pro()));
    expect(r.problems).toEqual([]);
    expect(r.pros[0]).toMatchObject({
      sheetId: "V03",
      businessName: "Petal Party Decor",
      phone: "+14085550103",
      email: "asha@example.com",
      cities: ["Fremont", "Milpitas", "San Jose"],
      travel: { free_cities: ["Fremont"], fee_outside_cents: 2000 },
      leadTimeDays: 7,
      bakerPermit: null,
      openToCustom: true,
    });
  });

  it("skips the sheet's grey example rows", () => {
    const r = readVendorsCsv(vendorsCsv(pro({ "Vendor ID": "V01", "Business name": "Example: Balloon Bliss Decor", Notes: "Example row: overwrite or delete" }), pro()));
    expect(r.skipped).toBe(1);
    expect(r.pros.map((p) => p.sheetId)).toEqual(["V03"]);
  });

  it.each([
    [{ "Vendor ID": "" }, /Vendor ID/],
    [{ "Main category": "Magicians" }, /isn't one of the sheet's categories/],
    [{ "Phone (with country code)": "555 0103" }, /country code/],
    [{ "Baker permit": "Licensed" }, /permit/],
    [{ "Areas served (cities or ZIPs)": "" }, /cities or ZIPs/],
  ])("a row with %o is reported, with its row number", (over, message) => {
    const r = readVendorsCsv(vendorsCsv(pro(over)));
    expect(r.pros).toEqual([]);
    expect(r.problems).toEqual([{ tab: "Vendors", row: 2, message: expect.stringMatching(message) }]);
  });

  it("a tab with the wrong columns is turned away", () => {
    expect(readVendorsCsv("Name,Phone\nA,1\n").problems[0].message).toMatch(/"Vendor ID" column is missing/);
  });
});

describe("the Options tab", () => {
  it("reads an option in the price rule's shape, with the public price as the price", () => {
    const r = readOptionsCsv(optionsCsv(option(), option({ "Option name": "Balloon arch, big party", "Price rule": "Tiered", "Public price ($)": "650", "Good for (kids or servings, up to)": "60", "Extra per kid over the limit ($)": "8" })));
    expect(r.problems).toEqual([]);
    expect(r.options[0]).toMatchObject({ service: "decor", priceRule: "flat", publicCents: 35000, capKids: 40, tier: "standard", themeable: true, photosOk: true, photoLinks: ["drive.google.com/x1"] });
    expect(r.options[1]).toMatchObject({ priceRule: "tiered", publicCents: 65000, capKids: 60, extraPerKidCents: 800 });
  });

  it.each([
    [{ "Price rule": "Per person" }, /Flat, Tiered, Per head or Hourly/],
    [{ "Public price ($)": "" }, /public price/],
    [{ "Price rule": "Tiered", "Good for (kids or servings, up to)": "" }, /how many kids/i],
    [{ "Price rule": "Hourly", "Minimum hours": "" }, /minimum number of hours/],
    [{ Tier: "Deluxe" }, /Simple, Standard, Premium or Grand/],
  ])("a row with %o is reported", (over, message) => {
    const r = readOptionsCsv(optionsCsv(option(over)));
    expect(r.options).toEqual([]);
    expect(r.problems[0]).toEqual({ tab: "Options", row: 2, message: expect.stringMatching(message) });
  });

  it("the same option twice for one pro is reported", () => {
    expect(readOptionsCsv(optionsCsv(option(), option())).problems[0].message).toMatch(/listed twice/);
  });
});

describe("round trip", () => {
  it("writing then reading gives the same pros and options", () => {
    const pros = readVendorsCsv(vendorsCsv(pro(), pro({ "Vendor ID": "V04", "Business name": "Sweet Crumbs", "Main category": "Cakes & desserts", "Baker permit": "CFO Class A", "Phone (with country code)": "+1 510 555 0104" }))).pros;
    const opts = readOptionsCsv(
      optionsCsv(option(), option({ "Vendor ID": "V04", Category: "Cakes & desserts", "Option name": "Theme cake", "Public price ($)": "120.50", "Price rule": "Flat", "Photo 1 link": "" })),
    ).options;
    const again = readVendorsCsv(writeVendorsCsv(pros)).pros;
    expect(again).toEqual(pros);
    const map = Object.fromEntries(pros.map((p) => [p.sheetId, { name: p.businessName, bakerPermit: p.bakerPermit }]));
    const written = writeOptionsCsv(opts, map, config);
    expect(readOptionsCsv(written).options).toEqual(opts);
  });

  it("the download works out the example party and what the pro receives, as the sheet does", () => {
    const opts = readOptionsCsv(optionsCsv(option({ "Price rule": "Tiered", "Public price ($)": "300", "Good for (kids or servings, up to)": "10", "Extra per kid over the limit ($)": "15" }))).options;
    const rows = parseCsv(writeOptionsCsv(opts, { V03: { name: "Petal Party Decor", bakerPermit: null } }, config));
    const at = (c: string) => rows[1][rows[0].indexOf(c)];
    // 15 kids: $300 + 5 × $15 = $375; the pro receives $375 − 10%.
    expect(at("Vendor (auto)")).toBe("Petal Party Decor");
    expect(at("Price for example party ($)")).toBe("375");
    expect(at("Vendor receives ($)")).toBe("337.50");
  });
});
