import { describe, expect, it } from "vitest";
import { hostPlanningOpen } from "@/site";

describe("parents' planning switch", () => {
  it.each([
    ["live site, not switched on", { VERCEL_ENV: "production" }, false],
    ["live site, switched on", { VERCEL_ENV: "production", HOST_PLANNING: "open" }, true],
    ["live site, any other value", { VERCEL_ENV: "production", HOST_PLANNING: "yes" }, false],
    ["preview deploys", { VERCEL_ENV: "preview" }, true],
    ["this computer and tests", {}, true],
  ])("%s", (_name, env, open) => {
    expect(hostPlanningOpen(env as Record<string, string>)).toBe(open);
  });
});
