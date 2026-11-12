// Mia's output checker (mia-agent-spec.md § Safety, hard rule 2): block any $ amount, date or time
// that isn't in this turn's tool results or the saved brief, and any phone number or email address
// that no tool returned.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const FULL = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** 1–12 for a month word ("Jan", "January", "Sept"), otherwise 0. */
function monthOf(word: string): number {
  const w = word.toLowerCase();
  const full = FULL.indexOf(w);
  if (full >= 0) return full + 1;
  const short = MONTHS.indexOf(w === "sept" ? "sep" : w);
  return short >= 0 ? short + 1 : 0;
}

export interface CheckContext {
  toolResults: string[];
  brief: unknown;
}

export type CheckResult = { ok: true } | { ok: false; reason: string };

const digits = (s: string) => s.replace(/\D/g, "");

function allowedDates(source: string): Set<string> {
  const out = new Set<string>();
  for (const m of source.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) out.add(`${Number(m[2])}-${Number(m[3])}`);
  for (const m of source.matchAll(/\b([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?\b/g)) {
    const month = monthOf(m[1]);
    if (month) out.add(`${month}-${Number(m[2])}`);
  }
  return out;
}

export function checkOutput(text: string, ctx: CheckContext): CheckResult {
  const source = [...ctx.toolResults, JSON.stringify(ctx.brief ?? {})].join("\n");
  const sourceDigits = digits(source);

  // Whole numbers in the source; a price is allowed if it equals one of them in dollars or cents.
  const numbers = new Set([...source.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((n) => Number(n[0].replace(/,/g, ""))));
  for (const m of text.matchAll(/\$\s?\d[\d,]*(?:\.\d{2})?/g)) {
    const dollars = Number(m[0].replace(/[$\s,]/g, ""));
    if (!numbers.has(dollars) && !numbers.has(Math.round(dollars * 100))) return { ok: false, reason: `price ${m[0]} not from a tool` };
  }

  const dates = allowedDates(source);
  for (const m of text.matchAll(/\b([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?\b/g)) {
    const month = monthOf(m[1]);
    if (!month) continue;
    if (!dates.has(`${month}-${Number(m[2])}`)) return { ok: false, reason: `date ${m[0]} not from a tool` };
  }
  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\b/g)) {
    if (!dates.has(`${Number(m[1])}-${Number(m[2])}`)) return { ok: false, reason: `date ${m[0]} not from a tool` };
  }

  for (const m of text.matchAll(/\b\d{1,2}(?::\d{2})?\s?(?:am|pm)\b/gi)) {
    if (!source.toLowerCase().includes(m[0].toLowerCase().replace(/\s/g, "")) && !source.toLowerCase().includes(m[0].toLowerCase())) {
      return { ok: false, reason: `time ${m[0]} not from a tool` };
    }
  }

  for (const m of text.matchAll(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g)) {
    if (!sourceDigits.includes(digits(m[0]).slice(-10))) return { ok: false, reason: `phone ${m[0]} not from a tool` };
  }
  for (const m of text.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)) {
    if (!source.includes(m[0])) return { ok: false, reason: `email ${m[0]} not from a tool` };
  }
  return { ok: true };
}
