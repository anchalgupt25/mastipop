import { describe, expect, it } from "vitest";
import { lowercasePath } from "@/proxy";

describe("capitalised links land on the page (MastiPop.com/Pro from WhatsApp was a 404)", () => {
  it.each([
    ["/Pro", "/pro"],
    ["/PRO", "/pro"],
    ["/Pro/", "/pro/"],
    ["/Pro/Signin", "/pro/signin"],
    ["/pro/Profile", "/pro/profile"],
    ["/Plan", "/plan"],
    ["/Waitlist", "/waitlist"],
    ["/Workshops", "/workshops"],
    ["/Ops/Pros", "/ops/pros"],
    ["/pro.", "/pro"],
    ["/Pro.", "/pro"],
    ["/pro%20", "/pro"],
    ["/pro),", "/pro"],
    ["/pro/signin.", "/pro/signin"],
  ])("%s → %s", (from, to) => {
    expect(lowercasePath(from)).toBe(to);
  });

  it.each([
    ["/pro"],
    ["/"],
    ["/pro/signin"],
    ["/About"], // not one of ours: the normal 404
  ])("%s is left alone", (path) => {
    expect(lowercasePath(path)).toBeNull();
  });

  it("tokens and ids keep their case", () => {
    expect(lowercasePath("/Pro/r/AbC123xYz")).toBe("/pro/r/AbC123xYz");
    expect(lowercasePath("/plan/r/AbC123xYz")).toBeNull();
    expect(lowercasePath("/I/AbC123")).toBe("/i/AbC123");
    expect(lowercasePath("/pro/quote/ab12/Photo/CD34")).toBeNull();
  });
});
