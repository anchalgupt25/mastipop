// The pro sign-up ribbon: each chat step (src/vendor/steps.ts) belongs to one of five short stages,
// shown as "Step N of 5" with five segments, as in the vendor prototype.
export const STAGES = [
  { title: "About you", steps: ["0", "0e", "0b", "1", "1b", "1d", "1t", "1c", "2", "2w", "2r", "2b", "2c", "3", "3e"] },
  { title: "Your best work", steps: ["4", "5"] },
  { title: "Your prices", steps: ["6", "6b"] },
  { title: "Where and when", steps: ["7", "7s"] },
  { title: "Last details", steps: ["8", "8e", "8c", "8z", "8a", "8b", "9", "10"] },
] as const;

export type Stage = { kind: "step"; n: number; of: number; title: string } | { kind: "sent"; of: number };

export function stageFor(stepId: string): Stage | null {
  if (stepId === "waitlisted") return null;
  if (stepId === "11") return { kind: "sent", of: STAGES.length };
  const i = STAGES.findIndex((s) => (s.steps as readonly string[]).includes(stepId));
  if (i < 0) throw new Error(`no stage for step ${stepId}`);
  return { kind: "step", n: i + 1, of: STAGES.length, title: STAGES[i].title };
}
