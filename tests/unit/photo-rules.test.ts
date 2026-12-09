// Flow 05 "Your photos": when a pro may change photos, and the note when a removal leaves too few.
import { describe, expect, it } from "vitest";
import { config } from "@/config";
import { canEditPhotos, photoShortfallNote } from "@/vendor/photo-rules";

const min = config.vendor_p0.min_work_photos_alpha;

describe("who may change their photos", () => {
  it.each([
    ["STARTED", true],
    ["PROFILE_DRAFT", true],
    ["TERMS_ACCEPTED", true],
    ["NEEDS_INFO", true],
    ["IN_REVIEW", true],
    ["APPROVED", true],
    ["ACTIVE", true],
    ["PRE_VETTED", false],
    ["DECLINED", false],
  ])("%s → %s", (state, ok) => {
    expect(canEditPhotos(state)).toBe(ok);
  });

  it("a removed pro can't", () => {
    expect(canEditPhotos("APPROVED", true)).toBe(false);
  });
});

describe("the note after a removal", () => {
  it("says nothing at or above the minimum", () => {
    expect(photoShortfallNote({ state: "PROFILE_DRAFT", count: min, hasLink: false }, config)).toBeNull();
  });

  it("says nothing when a page of their work counts instead", () => {
    expect(photoShortfallNote({ state: "PROFILE_DRAFT", count: 0, hasLink: true }, config)).toBeNull();
  });

  it.each([
    ["PROFILE_DRAFT", "before you submit"],
    ["TERMS_ACCEPTED", "before you submit"],
    ["IN_REVIEW", `needs at least ${min} to finish your review`],
    ["NEEDS_INFO", `needs at least ${min} to finish your review`],
    ["APPROVED", "so clients can see your work"],
  ])("%s below the minimum: plain words with how many more", (state, words) => {
    const note = photoShortfallNote({ state, count: min - 1, hasLink: false }, config)!;
    expect(note).toContain(words);
    expect(note).toContain(`That leaves ${min - 1 === 1 ? "1 photo" : `${min - 1} photos`}.`);
    expect(note).toContain("add 1 more");
    expect(note).not.toContain("!");
  });

  it("no photos left", () => {
    expect(photoShortfallNote({ state: "PROFILE_DRAFT", count: 0, hasLink: false }, config)).toBe(`That leaves no photos. Please add ${min} more before you submit.`);
  });
});
