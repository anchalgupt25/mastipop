// Coming back to sign-up: Mia welcomes them back with the question they're on, but never repeats a
// question that's already the last thing she said (founder saw the whole opening twice).
import { describe, expect, it } from "vitest";
import { dropRepeats, returningLine } from "@/vendor/opening";

const ask = "How long have you been making parties special?";

describe("Mia's line when a pro comes back", () => {
  it("says nothing new when her last message already asks this question", () => {
    expect(returningLine(ask, null, [{ from: "mia", text: `Hi, I'm Mia from MastiPop. ${ask}` }])).toBeNull();
    expect(returningLine(ask, "Asha", [{ from: "me", text: "Hi" }, { from: "mia", text: `Welcome back, Asha. ${ask}` }])).toBeNull();
  });
  it("welcomes them back by name with the question when the chat moved on", () => {
    expect(returningLine("Which city are you based in?", "Asha", [{ from: "mia", text: ask }, { from: "me", text: "3 to 10 years" }])).toBe("Welcome back, Asha. Which city are you based in?");
    expect(returningLine(ask, null, [])).toBe(`Welcome back. ${ask}`);
  });
});

describe("old repeats saved before the fix are hidden", () => {
  const opening = `Hi, I'm Mia from MastiPop. ${ask}`;
  it("hides a Mia message that only repeats the one just before it", () => {
    expect(dropRepeats([{ from: "mia", text: opening }, { from: "mia", text: `Welcome back. ${opening}` }])).toEqual([{ from: "mia", text: opening }]);
    expect(dropRepeats([{ from: "mia", text: opening }, { from: "mia", text: opening }])).toEqual([{ from: "mia", text: opening }]);
  });
  it("keeps everything else, including a welcome back after the pro answered", () => {
    const chat = [
      { from: "mia" as const, text: opening },
      { from: "me" as const, text: "3 to 10 years" },
      { from: "mia" as const, text: "Welcome back, Asha. What matters most to you?" },
    ];
    expect(dropRepeats(chat)).toEqual(chat);
    const twoQuestions = [{ from: "mia" as const, text: "Which city are you in?" }, { from: "mia" as const, text: "And your ZIP?" }];
    expect(dropRepeats(twoQuestions)).toEqual(twoQuestions);
  });
});
