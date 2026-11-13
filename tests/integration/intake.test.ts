// Intake state lives in the database (the booking is the truth, the chat is the log),
// resumes on the same device, writes server-side funnel events, and attaches to a host at the email gate.
import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { config } from "@/config";
import { FakeClock } from "@/time";
import { answer, attachToHost, getIntake, startIntake } from "@/intake/session";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

const deps = () => ({ db, clock: new FakeClock(new Date("2026-11-12T18:00:00Z")), config });

async function events(sessionId: string) {
  const rows = await db.execute(sql`select event, step, props from funnel_events where session_id = ${sessionId} order by at`);
  return rows as unknown as { event: string; step: string | null; props: Record<string, unknown> }[];
}

describe("intake session", () => {
  it("starts at the venue question and logs intake_start with its source", async () => {
    const s = await startIntake(deps(), { source: "qr", utm: { src: "talk-ghc" }, device: "phone" });
    const i = await getIntake(deps(), s.sessionId);
    expect(i.step.id).toBe("1");
    expect(await events(s.sessionId)).toEqual([expect.objectContaining({ event: "intake_start", props: expect.objectContaining({ source: "qr" }) })]);
  });

  it("saves checked answers to the booking and moves to the next step", async () => {
    const s = await startIntake(deps(), { source: "direct", utm: {}, device: "phone" });
    expect(await answer(deps(), { sessionId: s.sessionId, field: "venue_status", value: "pending" })).toMatchObject({ ok: true });
    expect((await getIntake(deps(), s.sessionId)).step.id).toBe("1b");
    expect(await answer(deps(), { sessionId: s.sessionId, field: "zip", value: "123" })).toMatchObject({ ok: false, reason: expect.any(String) });
    expect(await answer(deps(), { sessionId: s.sessionId, field: "zip", value: "94538" })).toMatchObject({ ok: true });
    const [b] = (await db.execute(sql`select zip, venue_status, state from bookings where id = ${s.bookingId}`)) as unknown as { zip: string; venue_status: string; state: string }[];
    expect(b).toEqual({ zip: "94538", venue_status: "pending", state: "INTAKE" });
  });

  it("resumes where the host left off", async () => {
    const s = await startIntake(deps(), { source: "direct", utm: {}, device: "phone" });
    await answer(deps(), { sessionId: s.sessionId, field: "venue_status", value: "booked" });
    await answer(deps(), { sessionId: s.sessionId, field: "venue", value: { address: "1 Park Ave, Fremont" } });
    const again = await startIntake(deps(), { sessionId: s.sessionId, source: "direct", utm: {}, device: "phone" });
    expect(again.bookingId).toBe(s.bookingId);
    expect((await getIntake(deps(), s.sessionId)).step.id).toBe("2");
  });

  it("logs a server-side funnel event per step answered, with no personal details", async () => {
    const s = await startIntake(deps(), { source: "direct", utm: {}, device: "desktop" });
    await answer(deps(), { sessionId: s.sessionId, field: "venue_status", value: "booked" });
    await answer(deps(), { sessionId: s.sessionId, field: "venue", value: { address: "1 Park Ave, Fremont" } });
    const ev = await events(s.sessionId);
    expect(ev.map((e) => e.event)).toEqual(["intake_start", "intake_step", "intake_step"]);
    expect(JSON.stringify(ev)).not.toContain("Park Ave");
  });

  it("'not sure yet' skips the question and logs intake_skip", async () => {
    const s = await startIntake(deps(), { source: "direct", utm: {}, device: "phone" });
    await answer(deps(), { sessionId: s.sessionId, field: "venue_status", value: "booked" });
    await answer(deps(), { sessionId: s.sessionId, field: "venue", value: { address: "x" } });
    await answer(deps(), { sessionId: s.sessionId, field: "occasion", value: "birthday" });
    await answer(deps(), { sessionId: s.sessionId, field: "date", skip: true });
    expect((await events(s.sessionId)).at(-1)).toMatchObject({ event: "intake_skip", props: { field: "date" } });
  });

  it("only the question being asked can be skipped (a later question can't be skipped unseen)", async () => {
    const s = await startIntake(deps(), { source: "direct", utm: {}, device: "phone" });
    await answer(deps(), { sessionId: s.sessionId, field: "venue_status", value: "booked" });
    const r = await answer(deps(), { sessionId: s.sessionId, field: "priorities", skip: true });
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/current question/) });
    expect((await getIntake(deps(), s.sessionId)).brief.skipped ?? []).not.toContain("priorities");
  });

  it("the email gate attaches the anonymous intake to the host", async () => {
    const s = await startIntake(deps(), { source: "direct", utm: {}, device: "phone" });
    const [h] = (await db.execute(sql`insert into hosts (email, email_verified_at) values (${`g${Date.now()}@example.com`}, now()) returning id`)) as unknown as { id: string }[];
    await attachToHost(deps(), { sessionId: s.sessionId, hostId: h.id });
    const [b] = (await db.execute(sql`select host_id from bookings where id = ${s.bookingId}`)) as unknown as { host_id: string }[];
    expect(b.host_id).toBe(h.id);
    expect((await getIntake(deps(), s.sessionId)).hasEmail).toBe(true);
  });
});
