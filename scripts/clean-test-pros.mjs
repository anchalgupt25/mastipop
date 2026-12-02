// Local only: hides test pros left by test runs, so the /ops New pros board shows your own tries.
// A test pro has a +1 555 phone or an @example.com email (the test-data rule), or never gave a phone
// or email (abandoned before the code step, or released by Start over). They're marked test_data, not
// deleted (several vendor tables are append-only). Refuses any database that isn't on this computer.
import postgres from "postgres";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const host = new URL(url).hostname;
if (!["127.0.0.1", "localhost"].includes(host)) {
  console.error(`Refusing: ${host} is not this computer.`);
  process.exit(1);
}
const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  const rows = await sql`
    update vendors set test_data = true
    where not test_data and not sample and sheet_id is null
      and (phone like '+1555%' or email like '%@example.com' or (phone is null and email is null))
    returning id`;
  console.log(rows.length ? `Hid ${rows.length} test pros from the New pros board.` : "No test pros to hide.");
} finally {
  await sql.end();
}
