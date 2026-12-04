// The pro sign-up ribbon (vendor prototype "Step N of 5"): every chat step belongs to one of five
// short stages, so a pro always sees how far along they are and that it ends.
import { describe, expect, it } from "vitest";
import { STAGES, stageFor } from "@/vendor/stages";

describe("pro sign-up stages", () => {
  it("there are five, in the prototype's order", () => {
    expect(STAGES.map((s) => s.title)).toEqual(["About you", "Your best work", "Your prices", "Where and when", "Last details"]);
  });

  it.each([
    ["0", 1], ["0b", 1], ["1", 1], ["1b", 1], ["1c", 1], ["2", 1], ["2b", 1], ["2c", 1], ["3", 1],
    ["4", 2], ["5", 2],
    ["6", 3], ["6b", 3],
    ["7", 4],
    ["8", 5], ["8e", 5], ["8z", 5], ["3e", 1], ["2w", 1], ["2x", 1], ["2r", 1], ["8c", 5], ["8a", 5], ["8b", 5], ["9", 5], ["10", 5],
  ])("step %s is stage %i", (step, n) => {
    expect(stageFor(step)).toMatchObject({ kind: "step", n, of: 5, title: STAGES[n - 1].title });
  });

  it("after sending the profile every stage is done", () => {
    expect(stageFor("11")).toEqual({ kind: "sent", of: 5 });
  });

  it("a pro outside the launch area sees no ribbon", () => {
    expect(stageFor("waitlisted")).toBeNull();
  });

  it("a step nobody mapped fails loudly in tests rather than showing the wrong stage", () => {
    expect(() => stageFor("99")).toThrow(/no stage/);
  });
});
