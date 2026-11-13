// Activity ideas (flow 02 step 6c, founder Nov 12): 3 from config/activities.json, the first tied to
// the theme or what the child loves and two popular general ones, plus at most one creative idea of
// Mia's own, clearly labelled. Code checks Mia's idea before it's shown.
import { describe, expect, it } from "vitest";
import raw from "../../config/activities.json";
import { suggestActivities } from "@/intake/activities";
import { miaActivityIdea } from "@/intake/activity-idea";
import { FakeModelProvider, MemoryModelLog } from "@/mia";

const LIST = (raw as unknown as { activities: { id: string; name: string; ages: [number, number] }[] }).activities;

describe("activities from the list", () => {
  it("every activity has an id, a name, a short description and an age range", () => {
    for (const a of raw.activities) {
      expect(a.id).toMatch(/^[a-z0-9_]+$/);
      expect(a.name.length).toBeGreaterThan(2);
      expect(a.description.length).toBeLessThanOrEqual(120);
      expect(a.ages[0]).toBeLessThanOrEqual(a.ages[1]);
    }
    expect(new Set(raw.activities.map((a) => a.id)).size).toBe(raw.activities.length);
  });

  it("offers 3 different ones that fit the age", () => {
    const out = suggestActivities({ theme: "Dinosaurs", loves: ["dinosaurs"], age: 5, occasion: "birthday" });
    expect(out).toHaveLength(3);
    expect(new Set(out.map((a) => a.id)).size).toBe(3);
    for (const a of out) {
      const row = LIST.find((r) => r.id === a.id)!;
      expect(5).toBeGreaterThanOrEqual(row.ages[0]);
      expect(5).toBeLessThanOrEqual(row.ages[1]);
    }
  });

  it("the first is tied to the theme or what the child loves; the other two are general", () => {
    const out = suggestActivities({ theme: "Storybook and fairy tales", loves: ["books"], age: 5, occasion: "birthday" });
    expect(out[0]).toMatchObject({ id: "storytelling", fit: "theme" });
    expect(out.slice(1).every((a) => a.fit === "general")).toBe(true);
  });

  it("a theme with no tied activity still gets 3 general ones", () => {
    const out = suggestActivities({ theme: "Something unusual", loves: [], age: 6, occasion: "birthday" });
    expect(out).toHaveLength(3);
  });

  it("themeable activities say they can be made to match the theme", () => {
    const out = suggestActivities({ theme: "Under the sea", loves: [], age: 4, occasion: "birthday" });
    expect(out.some((a) => a.themeable)).toBe(true);
  });
});

describe("Mia's own idea", () => {
  const input = { theme: "Storybook and fairy tales", loves: ["books"], age: 5, avoid: ["Storytelling with props"] };
  const deps = (text: string | Error) => ({ provider: new FakeModelProvider({ "host.activity_idea": text instanceof Error ? text : { text } }), log: new MemoryModelLog() });

  it("returns her idea, labelled as hers", async () => {
    const idea = await miaActivityIdea(deps(JSON.stringify({ name: "Build a plush reading buddy", description: "Each child stuffs and dresses a soft toy to take home as a reading buddy." })), input);
    expect(idea).toEqual({ name: "Build a plush reading buddy", description: "Each child stuffs and dresses a soft toy to take home as a reading buddy.", source: "mia" });
  });

  it.each([
    ["a price", { name: "Plush buddies", description: "About $15 per child." }],
    ["a number of minutes", { name: "Plush buddies", description: "A 45 minute session." }],
    ["a vendor promise", { name: "Plush buddies", description: "Our vendor will bring everything." }],
    ["a repeat of a list item", { name: "Storytelling with props", description: "Stories read aloud." }],
    ["too long a name", { name: "x".repeat(70), description: "Fun." }],
  ])("drops an idea with %s", async (_why, idea) => {
    expect(await miaActivityIdea(deps(JSON.stringify(idea)), input)).toBeNull();
  });

  it("keeps a story idea that says 'book' (only booking promises are dropped)", async () => {
    const idea = { name: "Make-a-mini-book", description: "Kids draw and staple their own little picture book to take home." };
    expect(await miaActivityIdea(deps(JSON.stringify(idea)), input)).toMatchObject({ name: "Make-a-mini-book" });
    expect(await miaActivityIdea(deps(JSON.stringify({ name: "Story den", description: "Book now to reserve the den." })), input)).toBeNull();
  });

  it("if the model fails, the step still works without her idea", async () => {
    expect(await miaActivityIdea(deps(new Error("down")), input)).toBeNull();
    expect(await miaActivityIdea(deps("not json"), input)).toBeNull();
  });
});
