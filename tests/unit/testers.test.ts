// Private tester links (decisions 2026-12-22): only well-formed codes in TESTER_CODES count.
import { describe, expect, it } from "vitest";
import { greeting, TEST_RUN_LINE } from "@/server/quotes";
import { testerCodes, testerFor } from "@/testers";

const env = { TESTER_CODES: "priya:Abcdefgh12345678, raj:zz-ZZ_99887766554433,short:abc123,nocode,:Abcdefgh12345678x" };

describe("tester codes", () => {
  it("reads name:code pairs and ignores short codes, names without codes and codes without names", () => {
    expect([...testerCodes(env).entries()]).toEqual([
      ["Abcdefgh12345678", "priya"],
      ["zz-ZZ_99887766554433", "raj"],
    ]);
    expect(testerCodes({}).size).toBe(0);
  });

  it("finds the tester for a code, exactly as typed", () => {
    expect(testerFor("Abcdefgh12345678", env)).toBe("priya");
    expect(testerFor("abcdefgh12345678", env)).toBeNull(); // codes keep their capitals
    expect(testerFor("abc123", env)).toBeNull();
    expect(testerFor("", env)).toBeNull();
    expect(testerFor(undefined, env)).toBeNull();
    expect(testerFor("Abcdefgh12345678", {})).toBeNull();
  });
});

describe("what pros are told on a test run", () => {
  it("every message starts with the test line right after hello", () => {
    expect(greeting("Meera Rao", true)).toBe(`Hi Meera, it's Mia from MastiPop. ${TEST_RUN_LINE}`);
    expect(greeting(null, true)).toBe(`Hi, it's Mia from MastiPop. ${TEST_RUN_LINE}`);
    expect(greeting("Meera Rao")).toBe("Hi Meera, it's Mia from MastiPop.");
    expect(TEST_RUN_LINE).toBe("This is a test run as we get ready to launch in January.");
  });
});
