// Hard rule 2 and Mia's spec: no number Mia didn't read; no contact details that weren't in a tool result.
import { describe, expect, it } from "vitest";
import { checkOutput } from "@/mia/output-check";
import { suggestThemes } from "@/intake/themes";
import { filterVenuesToSources } from "@/intake/venues";
import { checkFunnelEvent } from "@/intake/funnel";

describe("output checker", () => {
  const ctx = { toolResults: ['{"zip":"94538","date":"2027-01-16"}'], brief: { kids: 15 } };

  it("blocks a $ amount that no tool returned", () => {
    expect(checkOutput("A package like that is about $1,200.", ctx)).toMatchObject({ ok: false, reason: expect.stringMatching(/\$1,200/) });
  });
  it("allows a $ amount that a tool returned", () => {
    expect(checkOutput("Packages usually come to $900–$1,400.", { ...ctx, toolResults: ['{"range":"$900–$1,400"}'] }).ok).toBe(true);
  });
  it("accepts a price the brief holds in cents", () => {
    expect(checkOutput("You said up to $1,500, got it.", { ...ctx, brief: { budget_cents: 150000 } }).ok).toBe(true);
  });
  it("doesn't let digits elsewhere in the brief excuse an invented price", () => {
    expect(checkOutput("That's about $453.", ctx).ok).toBe(false);
  });
  it("blocks a date that isn't in the brief or a tool result", () => {
    expect(checkOutput("Your vendors are confirmed for Dec 5.", ctx).ok).toBe(false);
  });
  it("allows the party date from the brief, in any common format", () => {
    expect(checkOutput("Lovely, a party on Jan 16!", ctx).ok).toBe(true);
    expect(checkOutput("Lovely, a party on January 16.", ctx).ok).toBe(true);
  });
  it("blocks phone numbers and emails that no tool returned", () => {
    expect(checkOutput("Call them on (408) 555-0123.", ctx).ok).toBe(false);
    expect(checkOutput("Write to party@example.com", ctx).ok).toBe(false);
    expect(checkOutput("Call them on (408) 555-0123.", { ...ctx, toolResults: ['{"phone":"(408) 555-0123"}'] }).ok).toBe(true);
  });
  it("ignores plain small numbers like guest counts", () => {
    expect(checkOutput("Got it: 15 kids and about 20 adults.", ctx).ok).toBe(true);
  });
});

describe("theme ideas (config/themes.json)", () => {
  it("offers at most 5, exactly one marked as Mia's pick", () => {
    const t = suggestThemes({ occasion: "birthday", age: 5, loves: ["dinosaurs", "trucks"] });
    expect(t.length).toBeGreaterThan(0);
    expect(t.length).toBeLessThanOrEqual(5);
    expect(t.filter((x) => x.recommended)).toHaveLength(1);
    expect(t.find((x) => x.recommended)?.name).toMatch(/Dinosaurs|Trucks/);
  });
  it.each([
    [["books"], "Storybook and fairy tales"],
    [["reading", "stories"], "Storybook and fairy tales"],
    [["the ocean", "sharks"], "Under the sea"],
    [["cooking"], "Little chef and baking"],
    [["drawing", "painting"], "Art party"],
    [["rockets"], "Space and rockets"],
    [["dancing"], "Bollywood dance party", 7],
  ])("matches what the child loves (%j → %s) by the theme's keywords", (loves, theme, age = 5) => {
    const t = suggestThemes({ occasion: "birthday", age, loves });
    expect(t.find((x) => x.recommended)?.name).toBe(theme);
    expect(t[0]).toMatchObject({ name: theme, matched: true });
  });
  it("matched themes come before popular ones", () => {
    const t = suggestThemes({ occasion: "birthday", age: 5, loves: ["books"] });
    const firstUnmatched = t.findIndex((x) => !x.matched);
    expect(t.slice(firstUnmatched === -1 ? t.length : firstUnmatched).every((x) => !x.matched)).toBe(true);
  });
  it("when nothing on the list fits, shows popular themes for the age with no pick", () => {
    const t = suggestThemes({ occasion: "birthday", age: 5, loves: ["knitting"] });
    expect(t.length).toBeGreaterThan(0);
    expect(t.every((x) => !x.matched && !x.recommended)).toBe(true);
  });
  it("fits the age", () => {
    const names = suggestThemes({ occasion: "birthday", age: 9, loves: [] }).map((x) => x.name);
    expect(names).not.toContain("Cocomelon");
  });
  it("baby showers get baby-shower themes", () => {
    const names = suggestThemes({ occasion: "baby_shower", loves: [] }).map((x) => x.name);
    expect(names).toContain("Baby in bloom");
    expect(names).not.toContain("Minecraft");
  });
});

describe("venues found by search", () => {
  const found = [
    { name: "Lake Elizabeth picnic area", phone: "(510) 555-0100", source_url: "https://fremont.gov/parks/lake-elizabeth" },
    { name: "Made-up Hall", phone: "(510) 555-0199", source_url: "https://invented.example/hall" },
    { name: "No Source Clubhouse", phone: "(510) 555-0111", source_url: "" },
  ];
  it("keeps only venues whose source page was in the search results", () => {
    const kept = filterVenuesToSources(found, ["https://fremont.gov/parks/lake-elizabeth", "https://other.example/x"]);
    expect(kept.map((v) => v.name)).toEqual(["Lake Elizabeth picnic area"]);
  });
  it("matches source pages ignoring a trailing slash or #fragment", () => {
    expect(filterVenuesToSources(found.slice(0, 1), ["https://fremont.gov/parks/lake-elizabeth/#map"])).toHaveLength(1);
  });
});

describe("funnel events (flow 09): allow-listed fields only", () => {
  it("accepts a known event with allowed props", () => {
    expect(checkFunnelEvent({ event: "intake_step", step: "3", props: { n: 3 } }).ok).toBe(true);
  });
  it("rejects an unknown event", () => {
    expect(checkFunnelEvent({ event: "made_up", props: {} }).ok).toBe(false);
  });
  it("rejects props that could carry a child's name, address, phone or free text", () => {
    for (const key of ["child_name", "address", "phone", "email", "text", "message"]) {
      expect(checkFunnelEvent({ event: "intake_step", step: "3", props: { [key]: "x" } }).ok, key).toBe(false);
    }
  });
});
