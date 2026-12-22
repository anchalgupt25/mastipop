// Before an e2e run: forget the sign-in codes sent to test addresses (@example.com) on this computer's
// database only, so the per-email hourly limit (business-rules §7) doesn't stop repeat runs. The limit
// itself is unchanged; real addresses and other databases are never touched.
import postgres from "postgres";

export async function clearTestCodes(): Promise<void> {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
  if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) return;
  const sql = postgres(url, { max: 1, connect_timeout: 5, onnotice: () => {} });
  try {
    await sql`delete from email_codes where email ilike '%@example.com'`;
    await sql`delete from vendor_codes where destination ilike '%@example.com'`;
  } catch (e) {
    console.warn(`Couldn't clear test codes: ${(e as Error).message}`);
  } finally {
    await sql.end();
  }
}
