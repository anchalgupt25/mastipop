// /workshops sign-ups in the database: one row per email, step 2 joins the same row only with the
// token from step 1, and answers are saved once.
import { afterAll, describe, expect, it } from "vitest";
import { sql as dsql } from "drizzle-orm";
import { MemoryOutbox, createSenders } from "@/adapters";
import { workshopSignups } from "@/db/schema";
import { detailsToken, listWorkshopSignups, saveWorkshopDetails, saveWorkshopSignup } from "@/workshops/save";
import type { WorkshopSignup } from "@/workshops/schema";
import { testDb } from "./db";

const { db, close } = testDb();
const quiet = () => createSenders({ mode: "log", outbox: new MemoryOutbox() });
afterAll(close);

const unique = () => `w${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`;
const signup = (email: string): WorkshopSignup => ({
  email,
  teach: "Baking or cooking",
  city: "Fremont",
  source: "talk-ghc",
  utm: { src: "talk-ghc" },
});
const rowsFor = (email: string) =>
  db
    .select()
    .from(workshopSignups)
    .where(dsql`lower(${workshopSignups.email}) = ${email.toLowerCase()}`);

describe("workshop sign-ups", () => {
  it("a new sign-up gets one confirmation email; a repeat gets none", async () => {
    const outbox = new MemoryOutbox();
    const send = createSenders({ mode: "log", outbox });
    const email = unique();
    await saveWorkshopSignup(db, send, signup(email));
    await saveWorkshopSignup(db, send, signup(email.toUpperCase()));
    expect(outbox.items).toEqual([expect.objectContaining({ channel: "email", template: "workshops_signup", to: email, mode: "log" })]);
  });

  it("if the confirmation email fails, the sign-up is still saved", async () => {
    const email = unique();
    const failing = {
      ...quiet(),
      email: async () => {
        throw new Error("Resend rejected the email (403)");
      },
    };
    const errors: unknown[] = [];
    expect((await saveWorkshopSignup(db, failing, signup(email), { onEmailError: (e) => errors.push(e) })).status).toBe("joined");
    expect(await rowsFor(email)).toHaveLength(1);
    expect(errors).toHaveLength(1);
  });

  it("saves step 1 with its source", async () => {
    const email = unique();
    expect((await saveWorkshopSignup(db, quiet(), signup(email))).status).toBe("joined");
    const [row] = await rowsFor(email);
    expect(row).toMatchObject({
      teach: "Baking or cooking",
      city: "Fremont",
      source: "talk-ghc",
      utm: { src: "talk-ghc" },
      stage: null,
      detailsAt: null,
    });
  });

  it("a repeat email (any capitals) adds no row and keeps the first answers", async () => {
    const email = unique();
    const first = await saveWorkshopSignup(db, quiet(), signup(email));
    const again = await saveWorkshopSignup(db, quiet(), {
      ...signup(email.toUpperCase()),
      city: "Dublin",
    });
    expect(again).toEqual({ status: "already", token: first.token });
    const rows = await rowsFor(email);
    expect(rows).toHaveLength(1);
    expect(rows[0].city).toBe("Fremont");
  });

  it("step 2 fills the same row, once", async () => {
    const email = unique();
    const { token } = await saveWorkshopSignup(db, quiet(), signup(email));
    expect(
      await saveWorkshopDetails(db, token, {
        stage: "A few classes so far",
        blocker: "Making flyers or promoting it",
        venue: "My home",
        phone: "+14085550199",
      }),
    ).toBe("saved");
    expect(await saveWorkshopDetails(db, token, { stage: "Every week or more" })).toBe("ignored");
    const [row] = await rowsFor(email);
    expect(row).toMatchObject({
      stage: "A few classes so far",
      blocker: "Making flyers or promoting it",
      venue: "My home",
      phone: "+14085550199",
    });
    expect(row.detailsAt).toBeInstanceOf(Date);
  });

  it("step 2 with a bad or missing token changes nothing", async () => {
    const email = unique();
    const { token } = await saveWorkshopSignup(db, quiet(), signup(email));
    const id = token.split(".")[0];
    expect(await saveWorkshopDetails(db, `${id}.forged`, { venue: "My home" })).toBe("ignored");
    expect(await saveWorkshopDetails(db, "", { venue: "My home" })).toBe("ignored");
    expect((await rowsFor(email))[0].venue).toBeNull();
    // A token for some other id doesn't touch this row either.
    expect(await saveWorkshopDetails(db, detailsToken("00000000-0000-4000-8000-000000000000"), { venue: "My home" })).toBe("ignored");
  });

  it("the database refuses a source or phone in the wrong shape", async () => {
    await expect(
      db.insert(workshopSignups).values({
        email: unique(),
        teach: "x",
        city: "y",
        source: "Has Spaces",
      }),
    ).rejects.toThrow();
    await expect(db.insert(workshopSignups).values({ email: unique(), teach: "x", city: "y", phone: "555" })).rejects.toThrow();
  });

  it("lists newest first", async () => {
    const a = unique();
    await saveWorkshopSignup(db, quiet(), signup(a));
    const list = await listWorkshopSignups(db);
    expect(list[0].email).toBe(a);
  });
});
