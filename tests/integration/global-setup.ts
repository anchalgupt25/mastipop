// Integration tests run against the local Supabase database in Docker.
import postgres from "postgres";
import { hideTestPros } from "../hide-test-pros";
import { releaseTestJobs } from "../release-test-jobs";
import { testDatabaseUrl } from "./db";

export default async function setup() {
  const sql = postgres(testDatabaseUrl(), { max: 1, connect_timeout: 5, onnotice: () => {} });
  try {
    const [row] = await sql`select to_regclass('public.transitions') as t`;
    if (!row.t) throw new Error("tables missing");
  } catch (e) {
    throw new Error(
      `Integration tests need the local database with migrations applied.\n` +
        `Start Docker Desktop, then run: pnpm db:start && pnpm db:reset\n(${(e as Error).message})`,
    );
  } finally {
    await sql.end();
  }
  // Test pros from earlier runs shouldn't look busy to this one.
  await releaseTestJobs();
  // After the run: hide the test pros it made from the local /ops New pros board, and free their dates.
  return async () => {
    hideTestPros();
    await releaseTestJobs();
  };
}
