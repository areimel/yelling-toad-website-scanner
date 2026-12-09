// CSV cell and line formatting (RFC 4180). Pure: no electron, no node imports. File and sink writing is in csvWrite.ts.
import type { Cell } from "../../../shared/crawl/types";

/** Written first so spreadsheets read the file as UTF-8. */
export const CSV_BOM = "﻿";

/**
 * One cell as CSV text. Null is empty. Strings starting with = + - @ tab or CR get a leading apostrophe so a
 * spreadsheet never runs them as a formula (numbers are never prefixed). Quotes, commas and line breaks are quoted.
 */
export function csvCell(value: Cell): string {
  if (value === null) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** One CSV record, CRLF terminated. */
export function csvLine(cells: readonly Cell[]): string {
  return `${cells.map(csvCell).join(",")}\r\n`;
}
