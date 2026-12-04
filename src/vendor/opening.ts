// Mia's line when a pro comes back to sign-up after a while.

/** "Welcome back" with the question they're on, or null when that question is already her last message. */
export function returningLine(question: string, name: string | null, history: { from: "mia" | "me"; text: string }[]): string | null {
  const last = history.at(-1);
  if (last?.from === "mia" && last.text.includes(question)) return null;
  return `${name ? `Welcome back, ${name}.` : "Welcome back."} ${question}`;
}

/** Hides a Mia message that only repeats her message just before it ("Welcome back. " + the same words). */
export function dropRepeats<T extends { from: "mia" | "me"; text: string }>(chat: T[]): T[] {
  return chat.filter((m, i) => {
    const prev = chat[i - 1];
    if (!prev || prev.from !== "mia" || m.from !== "mia") return true;
    const rest = m.text.replace(/^Welcome back(, [^.]+)?\.\s*/, "");
    return rest !== prev.text;
  });
}
