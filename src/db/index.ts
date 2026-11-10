// Server-only database access. The browser never connects directly; it goes
// through server code or RLS-protected queries.
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;
export interface Db {
  db: Database;
  close: () => Promise<void>;
}

export function createDb(url: string, opts: { max?: number } = {}): Db {
  // prepare: false works with Supabase's transaction pooler in production.
  const client = postgres(url, { max: opts.max ?? 10, prepare: false, onnotice: () => {} });
  return { db: drizzle(client, { schema }), close: () => client.end() };
}

export { schema };
