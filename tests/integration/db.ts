import { createDb, type Db } from "@/db";

/** Local Supabase database. Never a cloud project: tests refuse any other host. */
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
  const host = new URL(url).hostname;
  if (!["127.0.0.1", "localhost"].includes(host)) throw new Error(`tests only run against a local database, not ${host}`);
  return url;
}

export function testDb(): Db {
  return createDb(testDatabaseUrl(), { max: 5 });
}
