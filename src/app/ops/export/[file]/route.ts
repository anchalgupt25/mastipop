// Download the price table as the rate-card workbook's two tabs (Vendors.csv, Options.csv), and the
// /workshops sign-ups (workshops.csv), and the parents' waitlist (waitlist.csv). Founder only; sample pros are never included.
import { cookies } from "next/headers";
import { config } from "@/config";
import { opsUser } from "@/auth/ops";
import { sheetRows } from "@/ops/price-table";
import { writeOptionsCsv, writeVendorsCsv } from "@/ops/rate-card-sheet";
import { serverDb } from "@/server/db";
import { formatLocal, systemClock } from "@/time";
import { toCsv } from "@/ops/csv";
import { listWorkshopSignups, workshopCsvRows } from "@/workshops/save";
import { hostWaitlistCsvRows, listHostWaitlist } from "@/waitlist/list";

export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const db = serverDb();
  const email = await opsUser({ db, clock: systemClock }, (await cookies()).get("mp_ops")?.value);
  if (!email) return new Response("Please sign in to /ops.", { status: 401 });
  const { file } = await ctx.params;
  if (file === "workshops.csv") {
    const body = toCsv(workshopCsvRows(await listWorkshopSignups(db), (d) => formatLocal(d, config)));
    return new Response(body, {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="MastiPop workshops sign-ups.csv"`, "cache-control": "no-store" },
    });
  }
  if (file === "waitlist.csv") {
    const body = toCsv(hostWaitlistCsvRows(await listHostWaitlist(db), (d) => formatLocal(d, config)));
    return new Response(body, {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="MastiPop parents waitlist.csv"`, "cache-control": "no-store" },
    });
  }
  const rows = await sheetRows(db);
  const body = file === "vendors.csv" ? writeVendorsCsv(rows.pros) : file === "options.csv" ? writeOptionsCsv(rows.options, rows.permits, config) : null;
  if (body === null) return new Response("Not found", { status: 404 });
  const name = file === "vendors.csv" ? "MastiPop rate card - Vendors.csv" : "MastiPop rate card - Options.csv";
  return new Response(body, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
  });
}
