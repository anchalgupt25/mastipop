// Append-only logs can't be edited, and the public Data API roles can't read anything.
import { afterAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { testDatabaseUrl } from "./db";

const sql = postgres(testDatabaseUrl(), { max: 1, onnotice: () => {} });
afterAll(() => sql.end());

describe("append-only logs", () => {
  for (const table of ["transitions", "messages", "model_calls"]) {
    it(`${table}: rows can be added but never changed or deleted`, async () => {
      const [row] =
        table === "transitions"
          ? await sql`insert into transitions (entity, entity_id, from_state, to_state, actor) values ('booking', gen_random_uuid(), 'INTAKE', 'PACKAGE_SHOWN', 'host') returning id`
          : table === "messages"
            ? await sql`insert into messages (thread, direction, channel, body, mode) values ('host:test', 'out', 'email', 'hi', 'log') returning id`
            : await sql`insert into model_calls (role, task, model, input_hash) values ('host', 'chat', 'fake', 'x') returning id`;
      await expect(sql.unsafe(`update ${table} set created_at = now() where id = $1`, [row.id])).rejects.toThrow(/append-only/);
      await expect(sql.unsafe(`delete from ${table} where id = $1`, [row.id])).rejects.toThrow(/append-only/);
    });
  }
});

describe("row-level security", () => {
  const tables = ["hosts", "vendors", "bookings", "jobs", "vendor_requests", "photo_checks", "transitions", "scheduled_jobs", "messages", "model_calls", "model_config", "waitlist", "intake_sessions", "funnel_events", "email_codes", "host_sessions", "magic_links", "venues", "ops_flags"];

  it("is on for every table", async () => {
    const rows = await sql`select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'`;
    for (const t of tables) {
      expect(rows.find((r) => r.relname === t)?.relrowsecurity, t).toBe(true);
    }
  });

  it("the public (anon) and signed-in roles see no rows until a slice adds a policy", async () => {
    await sql`insert into bookings default values`;
    for (const role of ["anon", "authenticated"]) {
      const rows = await sql.begin(async (tx) => {
        await tx.unsafe(`set local role ${role}`);
        return tx`select count(*)::int as n from bookings`;
      });
      expect(rows[0].n, role).toBe(0);
    }
  });
});
