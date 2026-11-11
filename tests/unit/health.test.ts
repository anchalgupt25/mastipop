import { describe, expect, it } from "vitest";
import { classifyDbError } from "@/server/health";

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
