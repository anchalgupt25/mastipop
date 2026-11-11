// Turns a database error into a short, safe label for /api/health.
// Never includes the connection address, user or password.
export type DbStatus = "ok" | "not_configured" | "bad_url" | "auth_failed" | "host_not_found" | "unreachable" | "missing_tables" | "error";

export function classifyDbError(err: unknown): DbStatus {
  const e = err as { code?: string; message?: string; cause?: { code?: string } };
  const code = e?.code ?? e?.cause?.code ?? "";
  const msg = String(e?.message ?? "");
  if (code === "28P01" || code === "28000" || /password authentication failed|tenant or user not found/i.test(msg)) return "auth_failed";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "host_not_found";
  if (["ECONNREFUSED", "ETIMEDOUT", "ECONNRESET", "CONNECT_TIMEOUT"].includes(code)) return "unreachable";
  if (code === "42P01") return "missing_tables";
  if (code === "ERR_INVALID_URL" || /invalid url/i.test(msg)) return "bad_url";
  return "error";
}
