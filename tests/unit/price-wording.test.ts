// Hard rule 11 (principal model, business-rules §1.0): nothing a family reads says they pay the pros'
// own prices, or that there are no fees or markup. Scans the host-facing code, emails and Mia's prompt.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PROMISE } from "@/site";

const ROOT = join(__dirname, "../..");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|html)$/.test(f) ? [p] : [];
  });
const RETIRED = [/pay what (pros|vendors) charge/i, /no mastipop fees?/i, /no (hidden )?fees/i, /no markup/i, /mastipop fee: \$0/i];

describe("price wording (hard rule 11)", () => {
  it("the site-wide price line is the all-in one", () => {
    expect(PROMISE).toBe("One price for your whole party. Every pro is vetted by MastiPop, and nothing is added at checkout.");
  });

  it.each(["src/app", "src/components", "src/waitlist", "src/mia", "src/server", "docs/email-templates"])("no retired promise in %s", (dir) => {
    const hits = files(join(ROOT, dir)).flatMap((f) =>
      RETIRED.filter((re) => re.test(readFileSync(f, "utf8"))).map((re) => `${f.replace(ROOT, "")}: ${re}`),
    );
    expect(hits).toEqual([]);
  });
});
