// /workshops sign-up: the form checks, where a visitor came from, the step-2 link and the CSV.
import { describe, expect, it } from "vitest";
import { parseWorkshopDetails, parseWorkshopSignup } from "@/workshops/schema";
import { cleanSource, workshopSource } from "@/workshops/source";
import { detailsToken, idFromToken, workshopCsvRows, type WorkshopSignupRow } from "@/workshops/save";

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const good = {
  email: " Neha@Example.com ",
  teach: "Baking or cooking",
  city: "Fremont",
  source: "ig",
};

describe("parseWorkshopSignup (step 1)", () => {
  it("accepts email, what they teach and city, with the source and tags", () => {
    const r = parseWorkshopSignup(fd({ ...good, src: "ig", utm_campaign: "launch" }));
    expect(r).toEqual({
      ok: true,
      value: {
        email: "neha@example.com",
        teach: "Baking or cooking",
        city: "Fremont",
        source: "ig",
        utm: { src: "ig", utm_campaign: "launch" },
      },
    });
  });

  it("accepts makeup and hair teachers", () => {
    const r = parseWorkshopSignup(fd({ ...good, teach: "Makeup, hair or beauty" }));
    expect(r.ok && r.value.teach).toBe("Makeup, hair or beauty");
  });

  it.each([
    [{ ...good, email: "neha" }, { email: "Please enter a valid email, like name@example.com." }],
    [{ ...good, teach: "" }, { teach: "Pick what you teach and where." }],
    [{ ...good, city: "Paris" }, { city: "Pick what you teach and where." }],
  ])("rejects %o", (input, errors) => {
    expect(parseWorkshopSignup(fd(input))).toEqual({ ok: false, errors });
  });

  it("drops a filled honeypot ('company') as a bot", () => {
    expect(parseWorkshopSignup(fd({ ...good, company: "Acme" }))).toEqual({
      ok: false,
      bot: true,
      errors: {},
    });
  });

  it("cleans whatever source the browser sends", () => {
    const r = parseWorkshopSignup(fd({ ...good, source: "<script>alert(1)</script>" }));
    expect(r.ok && r.value.source).toBe("script-alert-1-script");
  });
});

describe("workshopSource", () => {
  it.each([
    [{ src: "talk-ghc", utm_source: "ig" }, "talk-ghc"],
    [{ utm_source: "WhatsApp" }, "whatsapp"],
    [{ referrer: "https://www.instagram.com/p/abc" }, "instagram.com"],
    [{ referrer: "https://mastipop.com/pros", ownHost: "mastipop.com" }, "direct"],
    [{ referrer: "not a url" }, "direct"],
    [{}, "direct"],
  ])("%o → %s", (p, want) => expect(workshopSource(p)).toBe(want));

  it("keeps sources short and plain", () => {
    expect(cleanSource("x".repeat(80))).toHaveLength(60);
    expect(cleanSource("   ")).toBe("direct");
  });
});

describe("parseWorkshopDetails (step 2, optional)", () => {
  it("everything is optional", () => {
    expect(parseWorkshopDetails(fd({ stage: "", blocker: "", venue: "", phone: "" }))).toEqual({ ok: true, value: {} });
  });

  it("saves stage, blocker, venue and a US mobile as +1", () => {
    const r = parseWorkshopDetails(
      fd({
        stage: "Every week or more",
        blocker: "Filling classes every week",
        venue: "Park or clubhouse",
        phone: "(408) 555-0199",
      }),
    );
    expect(r).toEqual({
      ok: true,
      value: {
        stage: "Every week or more",
        blocker: "Filling classes every week",
        venue: "Park or clubhouse",
        phone: "+14085550199",
      },
    });
  });

  it("rejects a short number and unknown choices", () => {
    expect(parseWorkshopDetails(fd({ phone: "555-01" }))).toEqual({
      ok: false,
      errors: { phone: "Check the mobile number. It should have 10 digits." },
    });
    expect(parseWorkshopDetails(fd({ venue: "The moon" })).ok).toBe(false);
  });
});

describe("step-2 token", () => {
  const id = "0b6c2f1e-1b1a-4c3d-9e8f-0123456789ab";
  it("round-trips and refuses anything tampered with", () => {
    expect(idFromToken(detailsToken(id))).toBe(id);
    const [, sig] = detailsToken(id).split(".");
    const flipped = (sig[0] === "a" ? "b" : "a") + sig.slice(1);
    expect(idFromToken(`${id}.${flipped}`)).toBeNull();
    expect(idFromToken(detailsToken(id).replace(id, "1b6c2f1e-1b1a-4c3d-9e8f-0123456789ab"))).toBeNull();
    expect(idFromToken(`${id}.nope`)).toBeNull();
    expect(idFromToken("")).toBeNull();
  });
});

describe("workshopCsvRows", () => {
  it("one row per sign-up; formula-looking cells are neutralised but phone numbers are not", () => {
    const row = {
      id: "x",
      createdAt: new Date("2026-12-07T18:00:00Z"),
      updatedAt: new Date(),
      email: "=cmd@example.com",
      teach: "Baking or cooking",
      city: "Fremont",
      source: "ig",
      utm: { src: "ig" },
      stage: null,
      blocker: null,
      venue: "My home",
      phone: "+14085550199",
      detailsAt: null,
    } satisfies WorkshopSignupRow;
    const [head, body] = workshopCsvRows([row], (d) => d.toISOString().slice(0, 10));
    expect(head[0]).toBe("Signed up (Pacific)");
    expect(body).toEqual(["2026-12-07", "'=cmd@example.com", "Baking or cooking", "Fremont", "ig", "src=ig", "", "", "My home", "+14085550199", ""]);
  });
});

describe("workshopsEmail", () => {
  it("HTML and plain text say the same things", async () => {
    const { workshopsEmail } = await import("@/workshops/email");
    const m = workshopsEmail();
    expect(m.template).toBe("workshops_signup");
    for (const line of [
      "Thank you for joining the MastiPop Workshops list!",
      "You're on the list. We'll be in touch as soon as we're ready to launch.",
      "Just reply to this email.",
    ]) {
      expect(m.body).toContain(line);
      expect(m.html.replace(/<[^>]+>/g, "")).toContain(line);
    }
  });
});
