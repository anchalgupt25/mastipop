import { describe, expect, it } from "vitest";
import { classifyDbError, settingsStatus } from "@/server/health";

describe("health: database error labels", () => {
  it.each([
    [{ code: "28P01", message: "password authentication failed for user" }, "auth_failed"],
    [{ message: "Tenant or user not found" }, "auth_failed"],
    [{ code: "ENOTFOUND" }, "host_not_found"],
    [{ code: "ECONNREFUSED" }, "unreachable"],
    [{ code: "42P01" }, "missing_tables"],
    [new TypeError("Invalid URL"), "bad_url"],
    [new Error("something else"), "error"],
  ])("%j → %s", (err, label) => {
    expect(classifyDbError(err)).toBe(label);
  });
});

describe("health: which settings are set (names only, never values)", () => {
  const full = {
    AUTH_SECRET: "a".repeat(32),
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SECRET_KEY: "sb_secret_x",
    ANTHROPIC_API_KEY: "sk-ant-x",
  };

  it("pro sign-up is ready when its four settings are there", () => {
    expect(settingsStatus(full)).toMatchObject({ pro_signup: "ready", missing: [] });
  });

  it.each(Object.keys(full))("names %s when it is missing", (name) => {
    const env = { ...full, [name]: undefined };
    const s = settingsStatus(env);
    expect(s.pro_signup).toBe("not_ready");
    expect(s.missing).toContain(name);
  });

  it("a blank or space-only value counts as missing", () => {
    expect(settingsStatus({ ...full, ANTHROPIC_API_KEY: "  " }).missing).toEqual(["ANTHROPIC_API_KEY"]);
  });

  it("a sign-in secret under 32 characters is too short", () => {
    const s = settingsStatus({ ...full, AUTH_SECRET: "short" });
    expect(s.pro_signup).toBe("not_ready");
    expect(s.too_short).toEqual(["AUTH_SECRET"]);
  });

  it("never echoes a value", () => {
    expect(JSON.stringify(settingsStatus(full))).not.toMatch(/sb_secret_x|sk-ant-x|aaaa/);
  });
});
