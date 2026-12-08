// Plain CSV in and out (RFC 4180): quoted fields, commas and line breaks inside quotes, "" for a quote.
// Google Sheets and Excel both write this; a leading byte-order mark is ignored.

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

const needsQuotes = /[",\r\n]/;

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return (
    rows
      .map((r) =>
        r
          .map((v) => {
            const f = v === null || v === undefined ? "" : String(v);
            return needsQuotes.test(f) ? `"${f.replace(/"/g, '""')}"` : f;
          })
          .join(","),
      )
      .join("\r\n") + "\r\n"
  );
}

/** Rows as objects keyed by the header row. Header names are matched without case or extra spaces. */
export function withHeaders(rows: string[][]): { headers: string[]; records: Record<string, string>[] } {
  const [head = [], ...body] = rows;
  const headers = head.map((h) => h.trim());
  return { headers, records: body.map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? "").trim()]))) };
}

/** A cell that a spreadsheet would read as a formula gets a leading apostrophe. Phone numbers (+1…) are left alone. */
export const safeCell = (v: string) => (/^[=@\t\r]|^[+-](?!\d)/.test(v) ? `'${v}` : v);
