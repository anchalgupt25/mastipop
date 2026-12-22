// Who is a tester on this request (decisions 2026-12-22): the private tester link's cookie, or a host
// account first saved from a test run. Planning opens for them even while it's off for the public.
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { hostFromSession } from "@/auth/host";
import { hosts } from "@/db/schema";
import { hostPlanningOpen } from "@/site";
import { testerFor } from "@/testers";
import { systemClock } from "@/time";
import { serverDb } from "./db";

export const TESTER_COOKIE = "mp_tester";
export const HOST_COOKIE_NAME = "mp_host";

export async function isTester(): Promise<boolean> {
  const jar = await cookies();
  if (testerFor(jar.get(TESTER_COOKIE)?.value)) return true;
  return hostIsTester(await hostFromSession({ db: serverDb(), clock: systemClock }, jar.get(HOST_COOKIE_NAME)?.value));
}

export async function hostIsTester(hostId: string | null): Promise<boolean> {
  if (!hostId) return false;
  const [h] = await serverDb().select({ since: hosts.testerSince }).from(hosts).where(eq(hosts.id, hostId));
  return !!h?.since;
}

/** Planning is open to everyone, or to this tester. */
export async function planningAllowed(): Promise<boolean> {
  return hostPlanningOpen() || (await isTester());
}
