// How Mia's first pick chooses a pro (business-rules §1.4 rules 5 and 8, decisions 2026-12-10), the
// founder's tags, the quiet hours for review reminders, and who gets review alerts.
import { describe, expect, it } from "vitest";
import { config } from "@/config";
import { createSenders, MemoryOutbox, twilioSmsTransport } from "@/adapters";
import type { Brief } from "@/intake/fields";
import { blockers, briefStyleWords, choose, styleMatch, type Offer, type PricedOption } from "@/package/build";
import { cleanTags } from "@/ops/pro-tags";
import { opsAlertEmails, opsAlertPhone, reminderSendTime } from "@/server/package-review";
import { afterQuietHours, localDateTime } from "@/time";

const brief: Brief = { zip: "94538", occasion: "birthday", date: "2027-02-20", kids: 15, theme: "Pastel jungle", child: { names: ["Test"], age_turning: 1 }, priorities: { decor: { wish: "must_have" } } };

function opt(id: string, cents: number, extra: Partial<PricedOption> = {}): PricedOption {
  return {
    area: "decor",
    label: "Decor",
    vendorId: `v-${id}`,
    displayName: id,
    sample: true,
    pkgId: `p-${id}`,
    name: id,
    includes: null,
    priceWords: "",
    where: null,
    travelFeeCents: 0,
    quoteCents: cents,
    hostLineCents: cents,
    vendorOfferCents: Math.round(cents * 0.9),
    paidDirect: false,
    why: [],
    mustHave: true,
    fit: 0,
    style: 0,
    levelRank: 3,
    lastOfferedAt: null,
    ...extra,
  };
}

describe("choosing a pro for one area (§1.4 rule 5)", () => {
  // Order: fit → within the target → style tags → level → fullest package → rotation.
  it.each<[string, PricedOption[], number, string]>([
    ["fit with the host's asks comes first, even over style and level", [opt("a", 300_00, { fit: 2 }), opt("b", 300_00, { fit: 1, style: 3, levelRank: 4 })], 500_00, "a"],
    ["an option over the target loses to one within it, whatever its level", [opt("premium", 600_00, { levelRank: 4 }), opt("standard", 400_00, { levelRank: 3 })], 500_00, "standard"],
    ["style tags beat level", [opt("styled", 300_00, { style: 2, levelRank: 2 }), opt("premium", 300_00, { style: 0, levelRank: 4 })], 500_00, "styled"],
    ["level beats price: Premium over a fuller Standard", [opt("premium", 300_00, { levelRank: 4 }), opt("standard", 450_00, { levelRank: 3 })], 500_00, "premium"],
    ["Trial is last", [opt("trial", 450_00, { levelRank: 1 }), opt("budget", 200_00, { levelRank: 2 })], 500_00, "budget"],
    ["same level: the fullest package within the target", [opt("small", 300_00), opt("full", 480_00)], 500_00, "full"],
    ["a full tie rotates: never given a job first", [opt("busy", 300_00, { lastOfferedAt: "2027-01-01T00:00:00.000Z" }), opt("new", 300_00, { lastOfferedAt: null })], 500_00, "new"],
    ["a full tie rotates: the longest ago next", [opt("recent", 300_00, { lastOfferedAt: "2027-01-04T00:00:00.000Z" }), opt("older", 300_00, { lastOfferedAt: "2026-12-01T00:00:00.000Z" })], 500_00, "older"],
    ["nothing within the target: the cheapest, then level", [opt("cheap-trial", 600_00, { levelRank: 1 }), opt("cheap-premium", 600_00, { levelRank: 4 }), opt("dear", 900_00, { levelRank: 4 })], 500_00, "cheap-premium"],
  ])("%s", (_name, options, target, want) => {
    const sorted = [...options].sort((x, y) => y.fit - x.fit || x.hostLineCents - y.hostLineCents);
    expect(choose(sorted, target, "decor", brief).displayName).toBe(want);
  });
});

describe("style and best-for tags", () => {
  const words = briefStyleWords(brief);
  it("match the theme, ideas and who the party is for", () => {
    expect(words).toContain("pastel jungle");
    expect(words).toContain("1st birthday");
    expect(words).toContain("toddlers");
    expect(styleMatch(["style:pastel", "best_for:1st birthday", "style:floral"], words)).toBe(2);
  });
  it("price and working-note tags never count", () => {
    expect(styleMatch(["price:budget", "note:on time", "note:pastel"], words)).toBe(0);
  });
  it("a baby shower matches baby-shower pros", () => {
    expect(styleMatch(["best_for:baby shower"], briefStyleWords({ ...brief, occasion: "baby_shower", child: undefined }))).toBe(1);
  });
});

describe("eligibility (§1.4 rule 8)", () => {
  const offer: Offer = {
    vendorId: "v1",
    displayName: "Pro",
    sample: true,
    bakerPermit: null,
    foundingUntil: null,
    city: "Fremont",
    cities: ["Fremont"],
    areaMiles: null,
    travelFeeRule: null,
    service: "decor",
    specialties: [],
    maxKids: 10,
    leadTimeDays: 60,
    pkg: { id: "p1", name: "Balloons", includes: null, priceRule: "flat", baseCents: 30000, capKids: null, extraPerKidCents: null, rateCents: null, minHours: null, publicPriceCents: 30000, leadTimeDays: null },
  };
  it("says why a pro can't be picked, in the founder's words", () => {
    const ctx = { today: "2027-01-05", config, busyVendorIds: new Set(["v1"]) };
    expect(blockers(offer, "decor", { ...brief, zip: "95112" }, ctx, "San Jose")).toEqual(["Doesn't serve San Jose", "Busy that day", "Up to 10 kids", "Needs 60 days' notice"]);
  });
  it("an eligible pro has no blockers", () => {
    expect(blockers({ ...offer, maxKids: null, leadTimeDays: 7 }, "decor", brief, { today: "2027-01-05", config }, "Fremont")).toEqual([]);
  });
});

describe("the founder's tags", () => {
  it("keeps known types, trims, drops duplicates", () => {
    expect(cleanTags(["style:pastel", "style: Pastel ", "price:mid", "bogus:x", "nocolon", "note:", "best_for:baby shower"])).toEqual(["style:pastel", "price:mid", "best_for:baby shower"]);
  });
});

describe("quiet hours for review reminders (11:30 pm to 8 am Pacific)", () => {
  const at = (d: string, t: string) => localDateTime(d, t);
  it.each([
    ["daytime stays", "2027-01-05", "14:00", "2027-01-05", "14:00"],
    ["just before quiet", "2027-01-05", "23:29", "2027-01-05", "23:29"],
    ["late night moves to 8 am next day", "2027-01-05", "23:45", "2027-01-06", "08:00"],
    ["early morning moves to 8 am same day", "2027-01-06", "03:10", "2027-01-06", "08:00"],
    ["8 am sharp stays", "2027-01-06", "08:00", "2027-01-06", "08:00"],
  ])("%s", (_n, d, t, wd, wt) => {
    expect(afterQuietHours(at(d, t), "23:30", "08:00").toISOString()).toBe(at(wd, wt).toISOString());
    expect(reminderSendTime(at(d, t), config).toISOString()).toBe(at(wd, wt).toISOString());
  });
  it("config holds the founder's numbers", () => {
    expect(config.package_review).toMatchObject({ enabled: true, host_promise_hours: 48, first_reminder_hours: 8, reminder_every_hours: 4, quiet_from: "23:30", quiet_until: "08:00" });
  });
});

describe("who hears about reviews", () => {
  it("alert emails default to the /ops list; the phone gets +1", () => {
    expect(opsAlertEmails({ OPS_EMAILS: "a@example.com" })).toEqual(["a@example.com"]);
    expect(opsAlertEmails({ OPS_EMAILS: "a@example.com", OPS_ALERT_EMAILS: "b@example.com, c@example.com" })).toEqual(["b@example.com", "c@example.com"]);
    expect(opsAlertPhone({ OPS_ALERT_PHONE: "(555) 010-0199" })).toBe("+15550100199");
    expect(opsAlertPhone({})).toBeNull();
  });
});

describe("texts", () => {
  it("are held until a Twilio sending number is set, then go through Twilio", async () => {
    const outbox = new MemoryOutbox();
    const calls: { url: string; body: string }[] = [];
    const fetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: String(init.body) });
      return new Response("{}", { status: 201 });
    }) as unknown as typeof globalThis.fetch;
    const send = createSenders({ mode: "live", outbox, liveEmail: async () => {}, liveSms: twilioSmsTransport({ accountSid: "AC1", apiKeySid: "SK1", apiKeySecret: "s", from: "+15550100000", fetch }) });
    await send.sms({ to: "+15550100199", template: "package_review_new", body: "MastiPop: review package #MP1" });
    expect(calls[0].url).toContain("/Accounts/AC1/Messages.json");
    expect(calls[0].body).toContain("To=%2B15550100199");
    expect(outbox.items[0]).toMatchObject({ channel: "sms", mode: "live" });

    const held = createSenders({ mode: "live", outbox: new MemoryOutbox(), liveEmail: async () => {} });
    await expect(held.sms({ to: "+15550100199", template: "t", body: "x" })).resolves.toBeUndefined();
  });
});
