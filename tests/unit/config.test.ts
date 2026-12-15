import { describe, expect, it } from "vitest";
import raw from "../../config/business-rules.json";
import { config, parseConfig, withOverrides } from "@/config";

describe("config/business-rules.json", () => {
  it("loads and validates", () => {
    expect(() => parseConfig(raw)).not.toThrow();
    expect(config.timezone).toBe("America/Los_Angeles");
  });

  it("fails loudly when a value is missing", () => {
    const broken = structuredClone(raw) as Record<string, unknown>;
    delete broken.commission;
    expect(() => parseConfig(broken)).toThrow(/commission/);
  });

  it("fails loudly when a value has the wrong type", () => {
    const broken = structuredClone(raw) as { commission: { vendor_pct: unknown } };
    broken.commission.vendor_pct = "10";
    expect(() => parseConfig(broken)).toThrow(/vendor_pct/);
  });

  it("rejects a payment schedule that doesn't end in the remainder", () => {
    const broken = structuredClone(raw) as { host_payments: { schedule: { pct: unknown }[] } };
    broken.host_payments.schedule[2].pct = 30;
    expect(() => parseConfig(broken)).toThrow(/remainder/);
  });

  it("has the host planning fee switched off (pilot and beta)", () => {
    expect(config.planning_fee.enabled).toBe(false);
  });

  it("has a flat 10% commission", () => {
    expect(config.commission.vendor_pct).toBe(10);
  });

  it("pays the pro 20% of their price within 24 h of booking and 70% on party day", () => {
    expect(config.vendor_payouts).toMatchObject({ first_pct_of_price: 20, first_due_hours_after_booked: 24, final_pct_of_price: 70 });
  });

  it("refuses payouts that don't add up to the price minus the commission", () => {
    expect(() => withOverrides({ vendor_payouts: { final_pct_of_price: 80 } })).toThrow(/final_pct_of_price must equal 100 - commission.vendor_pct \(90\)/);
    expect(() => withOverrides({ commission: { vendor_pct: 20 } })).toThrow(/vendor_payouts/);
  });

  it("can be overridden in tests without touching the file", () => {
    const on = withOverrides({ planning_fee: { enabled: true } });
    expect(on.planning_fee.enabled).toBe(true);
    expect(on.planning_fee.bands).toHaveLength(3);
    expect(config.planning_fee.enabled).toBe(false);
  });
});
