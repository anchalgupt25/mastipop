// Flow 10 part 2: which pros are asked, and what a pro's answer must say (business-rules §1.4 rule 14).
import { describe, expect, it } from "vitest";
import type { PricedOption } from "@/package/build";
import { checkAnswers, closenessFor, needsFounderOk, prosToAsk } from "@/quotes/rules";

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

describe("checking a pro's answers (fixed-price ask, decisions 2026-12-20)", () => {
  const ids = { photoIds: ["p1", "p2"] };
  const ok = (items: unknown[]) => checkAnswers({ items } as never, ids);

  it("every picture once, no strangers", () => {
    expect(ok([{ photo_id: "p1", answer: "not_this" }])).toMatchObject({ ok: false, reason: "Please answer for every picture." });
    expect(ok([{ photo_id: "p1", answer: "not_this" }, { photo_id: "p1", answer: "not_this" }]).ok).toBe(false);
    expect(ok([{ photo_id: "p1", answer: "not_this" }, { photo_id: "zz", answer: "not_this" }]).ok).toBe(false);
  });
  it("'similar, with changes' needs what would change", () => {
    expect(ok([{ photo_id: "p1", answer: "with_changes" }, { photo_id: "p2", answer: "not_this" }])).toMatchObject({ ok: false, reason: "What would you change for picture 1?" });
    expect(ok([{ photo_id: "p1", answer: "with_changes", changes: " Pastel balloons " }, { photo_id: "p2", answer: "as_is", changes: "ignored" }])).toEqual({
      ok: true,
      items: [
        { photoId: "p1", answer: "with_changes", changes: "Pastel balloons" },
        { photoId: "p2", answer: "as_is", changes: null },
      ],
    });
  });
  it.each(["backdrop_cents", "full_cents", "cake_cents", "price"])("an answer carrying a price (%s) is rejected: the price comes from their list", (k) => {
    expect(ok([{ photo_id: "p1", answer: "as_is", [k]: 40000 }, { photo_id: "p2", answer: "not_this" }])).toMatchObject({ ok: false, reason: "The price comes from your own list, so there's no price to add." });
  });
  it("an unknown answer is rejected", () => {
    expect(ok([{ photo_id: "p1", answer: "maybe" }, { photo_id: "p2", answer: "not_this" }])).toMatchObject({ ok: false, reason: "Can you recreate it for picture 1?" });
  });
});

describe("how close it will look", () => {
  it.each([
    ["as it is", "as_is", null, "same"],
    ["small changes", "with_changes", "small", "close"],
    ["large changes", "with_changes", "large", "different"],
    ["changes Mia couldn't sort count as large", "with_changes", null, "different"],
    ["can't recreate it", "not_this", null, null],
  ] as const)("%s → %s", (_, answer, size, want) => {
    expect(closenessFor(answer, size)).toBe(want);
  });
});

describe("founder OK on price (hard rule 11)", () => {
  it.each([
    ["at or under their highest public price", 50000, [50000], false],
    ["above it", 50000, [30000, 50001], true],
    ["no public price on file", null, [100], true],
  ] as const)("%s → %s", (_, max, prices, needs) => {
    expect(needsFounderOk([...prices], max)).toBe(needs);
  });
});
