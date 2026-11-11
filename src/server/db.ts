import "server-only";
import { createDb, type Database } from "@/db";

let cached: Database | undefined;

/** One shared connection pool per server process. DATABASE_URL is the local DB in dev, the pooler URL on Vercel. */
export function serverDb(): Database {
  if (cached) return cached;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");
  cached = createDb(url, { max: 3 }).db;
  return cached;
}
