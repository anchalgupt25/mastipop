// Test runs leave their test parents' jobs (hosts @example.com) asked, held or booked, which would mark
// the sample pros busy on those dates for the next run (§1.4 rule 8, busy pros aren't picked). Before
// and after a run, cancel those test jobs on this computer's database only. Never touches a real
// parent's booking (test-data rule: @example.com).
import postgres from "postgres";

export async function releaseTestJobs(): Promise<void> {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
  if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) return;
  const sql = postgres(url, { max: 1, connect_timeout: 5, onnotice: () => {} });
  try {
    await sql`
      update jobs set state = 'CANCELLED', version = jobs.version + 1, updated_at = now()
      from bookings b join hosts h on h.id = b.host_id
      where jobs.booking_id = b.id and h.email ilike '%@example.com' and jobs.state in ('SOURCING', 'HELD', 'BOOKED', 'ARRIVED')`;
  } catch (e) {
    console.warn(`Couldn't release test jobs: ${(e as Error).message}`);
  } finally {
    await sql.end();
  }
}
