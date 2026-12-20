import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DYNAMIC_ROUTES, lowercasePath } from "@/proxy";

describe("every link works whatever its capitals (MastiPop.com/Pro from WhatsApp was a 404)", () => {
  it.each([
    ["/Pro", "/pro"],
    ["/PRO", "/pro"],
    ["/Pro/", "/pro/"],
    ["/Pro/Signin", "/pro/signin"],
    ["/pro/Profile", "/pro/profile"],
    ["/Pro/Calendar", "/pro/calendar"],
    ["/Plan", "/plan"],
    ["/Waitlist", "/waitlist"],
    ["/Workshops", "/workshops"],
    ["/Privacy", "/privacy"],
    ["/Ops/Pros", "/ops/pros"],
    ["/Ops/Waitlist", "/ops/waitlist"],
    ["/About", "/about"],
    ["/pro.", "/pro"],
    ["/Pro.", "/pro"],
    ["/pro%20", "/pro"],
    ["/pro),", "/pro"],
    ["/pro/signin.", "/pro/signin"],
  ])("%s → %s", (from, to) => {
    expect(lowercasePath(from)).toBe(to);
  });

  it.each([["/pro"], ["/"], ["/pro/signin"], ["/plan/r/AbC123xYz"], ["/i/AbC123"], ["/ops/pros/9F2a-Bc"]])("%s is left alone", (path) => {
    expect(lowercasePath(path)).toBeNull();
  });

  it("codes and ids keep their case; the page names around them don't", () => {
    expect(lowercasePath("/Pro/R/AbC123xYz")).toBe("/pro/r/AbC123xYz");
    expect(lowercasePath("/Plan/R/AbC123xYz")).toBe("/plan/r/AbC123xYz");
    expect(lowercasePath("/I/AbC123")).toBe("/i/AbC123");
    expect(lowercasePath("/P/Ananya-1st")).toBe("/p/Ananya-1st");
    expect(lowercasePath("/Pro/Quote/Ab12/Photo/CD34")).toBe("/pro/quote/Ab12/photo/CD34");
    expect(lowercasePath("/Ops/Export/Payouts-Dec.csv.")).toBe("/ops/export/Payouts-Dec.csv");
  });

  it("knows every page with a code or id in it (a new [folder] in src/app must be added to DYNAMIC_ROUTES)", () => {
    const found: string[] = [];
    const walk = (dir: string, parts: string[]) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (!statSync(full).isDirectory() || name === "api") continue;
        const part = name.startsWith("(") ? null : name.startsWith("[") ? ":" : name;
        const next = part === null ? parts : [...parts, part];
        if (part === ":") found.push(next.join("/"));
        walk(full, next);
      }
    };
    walk(join(process.cwd(), "src/app"), []);
    expect(DYNAMIC_ROUTES.map((r) => r.join("/")).sort()).toEqual(found.sort());
  });
});
