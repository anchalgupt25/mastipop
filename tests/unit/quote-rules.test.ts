// Flow 10 part 2: which pros are asked to quote, and what a quote must say (business-rules §1.4 rule 14).
import { describe, expect, it } from "vitest";
import { config } from "@/config";
import type { PricedOption } from "@/package/build";
import { checkQuote, prosToAsk } from "@/quotes/rules";

const opt = (vendorId: string, x: Partial<PricedOption> = {}): PricedOption =>
  ({ vendorId, pkgId: `${vendorId}-p`, area: "decor", fit: 0, style: 0, levelRank: 3, lastOfferedAt: null, hostLineCents: 30000, ...x }) as PricedOption;

describe("which pros are asked", () => {
  it("one row per pro, at most n, skipping pros already asked", () => {
    const list = [opt("a"), opt("a", { pkgId: "a-2", fit: 1 }), opt("b"), opt("c"), opt("d")];
    const picked = prosToAsk(list, 3, new Set(["c"]));
    expect(picked.map((o) => o.vendorId)).toEqual(["a", "b", "d"]);
    expect(picked[0].pkgId).toBe("a-2");
  });
  it.each([
    ["better fit first", [opt("a"), opt("b", { fit: 2 })], ["b", "a"]],
    ["then more style tags matched", [opt("a"), opt("b", { style: 2 })], ["b", "a"]],
    ["then higher founder level", [opt("a", { levelRank: 2 }), opt("b", { levelRank: 4 })], ["b", "a"]],
    ["then never given a job, then the longest ago", [opt("a", { lastOfferedAt: "2026-12-01" }), opt("b", { lastOfferedAt: "2026-11-01" }), opt("c")], ["c", "b", "a"]],
    ["price doesn't decide: the quote sets it", [opt("a", { hostLineCents: 90000 }), opt("b", { hostLineCents: 10000 })], ["a", "b"]],
  ] as const)("%s", (_, list, order) => {
    expect(prosToAsk([...list], 5).map((o) => o.vendorId)).toEqual(order);
  });
});

describe("checking a pro's quote", () => {
  type Ctx = { area: "decor" | "cake"; photoIds: string[]; maxPublicCents: number | null };
  const decor: Ctx = { area: "decor", photoIds: ["p1", "p2"], maxPublicCents: 50000 };
  const ok = (items: unknown[], ctx: Ctx = decor) => checkQuote({ items } as never, ctx, config);

  it("every picture once, no strangers", () => {
    expect(ok([{ photo_id: "p1", answer: "not_this" }])).toMatchObject({ ok: false, reason: "Please answer for every picture." });
    expect(ok([{ photo_id: "p1", answer: "not_this" }, { photo_id: "p1", answer: "not_this" }]).ok).toBe(false);
    expect(ok([{ photo_id: "p1", answer: "not_this" }, { photo_id: "zz", answer: "not_this" }]).ok).toBe(false);
  });
  it("'with changes' needs what and how; anything they can make needs a price; closeness comes from the answer", () => {
    const base = { photo_id: "p1", full_cents: 40000 };
    expect(ok([{ ...base, answer: "with_changes" }, { photo_id: "p2", answer: "not_this" }])).toMatchObject({ ok: false, reason: "What would you change, and how for picture 1?" });
    expect(ok([{ photo_id: "p1", answer: "as_is", full_cents: 40000 }, { photo_id: "p2", answer: "not_this" }])).toMatchObject({ ok: true, items: [{ closeness: "same" }, { closeness: null }] });
    expect(ok([{ photo_id: "p1", answer: "as_is", closeness: "same" }, { photo_id: "p2", answer: "not_this" }])).toMatchObject({ ok: false, reason: "Please add a price for at least one size for picture 1." });
    const r = ok([{ ...base, answer: "with_changes", changes: "Pastel balloons instead of gold" }, { photo_id: "p2", answer: "not_this", full_cents: 1 }]);
    expect(r).toEqual({
      ok: true,
      needsFounderOk: false,
      items: [
        { photoId: "p1", answer: "with_changes", changes: "Pastel balloons instead of gold", closeness: "close", backdropCents: null, fullCents: 40000, cakeCents: null },
        { photoId: "p2", answer: "not_this", changes: null, closeness: null, backdropCents: null, fullCents: null, cakeCents: null },
      ],
    });
  });
  it("prices are whole cents above zero and under the sanity cap", () => {
    for (const bad of [0, -5, 12.5, config.quotes.max_price_cents + 1]) {
      expect(ok([{ photo_id: "p1", answer: "as_is", closeness: "same", backdrop_cents: bad }, { photo_id: "p2", answer: "not_this" }]).ok).toBe(false);
    }
  });
  it.each([
    ["at or under their highest public price", 50000, 50000, false],
    ["above it", 50000, 50001, true],
    ["no public price on file", null, 100, true],
  ] as const)("a price %s → founder OK needed: %s", (_, max, price, needs) => {
    const r = ok([{ photo_id: "p1", answer: "as_is", closeness: "same", full_cents: price }, { photo_id: "p2", answer: "not_this" }], { ...decor, maxPublicCents: max });
    expect(r).toMatchObject({ ok: true, needsFounderOk: needs });
  });
  it("cake: one price, decor sizes are dropped", () => {
    const cake: Ctx = { area: "cake", photoIds: ["c1"], maxPublicCents: 20000 };
    expect(ok([{ photo_id: "c1", answer: "as_is", closeness: "same", backdrop_cents: 100 }], cake)).toMatchObject({ ok: false, reason: "Please add your price." });
    expect(ok([{ photo_id: "c1", answer: "as_is", closeness: "same", cake_cents: 15000, full_cents: 9 }], cake)).toMatchObject({ ok: true, items: [{ cakeCents: 15000, fullCents: null }] });
  });
});
