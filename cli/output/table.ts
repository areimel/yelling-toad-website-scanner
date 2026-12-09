import { type Ansi, createAnsi, visibleWidth } from "./ansi";
import { safeText } from "./safeText";

const SEPARATOR = "  ";
const ELLIPSIS = "…";

/** Terminal width assumed when stdout reports none (a pipe). */
export const DEFAULT_WIDTH = 100;

// Cells and values hold text from crawled pages: safeText turns every control character (ESC included, so no escape
// sequence survives) into a space, which also keeps each cell on one line. Callers pass PLAIN text; colour is added
// by `style` after cleaning and padding, so widths come from the plain text and a cell can never carry its own escapes.
const clean = safeText;

/** Colours the body cell at (row, col), both 0-based, given its cleaned and fitted text. Not called for empty cells. */
export type CellStyle = (row: number, col: number, text: string) => string;

// Cuts text to at most `limit` columns, ending a cut with an ellipsis.
function fitWidth(text: string, limit: number): string {
  if (limit <= 0) return "";
  if (visibleWidth(text) <= limit) return text;
  const room = limit - 1;
  let out = "";
  for (const ch of text) {
    const next = out + ch;
    if (visibleWidth(next) > room) break;
    out = next;
  }
  return out + ELLIPSIS;
}

function pad(plain: string, shown: string, width: number, align: "start" | "end"): string {
  const gap = " ".repeat(Math.max(0, width - visibleWidth(plain)));
  return align === "end" ? gap + shown : shown + gap;
}

// Shrinks the widest column one step at a time until the total fits, but never
// below one column.
function fitColumns(widths: number[], maxWidth: number): void {
  const total = (): number =>
    widths.reduce((sum, w) => sum + w, 0) + SEPARATOR.length * Math.max(0, widths.length - 1);
  while (total() > maxWidth) {
    let widest = -1;
    for (let i = 0; i < widths.length; i++) {
      if (widest < 0 || widths[i]! > widths[widest]!) widest = i;
    }
    if (widest < 0 || widths[widest]! <= 1) return;
    widths[widest] = widths[widest]! - 1;
  }
}

export function renderTable(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  o: { maxWidth?: number; align?: readonly ("start" | "end")[]; ansi?: Ansi; style?: CellStyle } = {},
): string {
  const cols = headers.length;
  if (cols === 0) return "";
  const head = headers.map(clean);
  const body = rows.map((row) => Array.from({ length: cols }, (_, i) => clean(row[i] ?? "")));

  const widths = head.map((h, i) =>
    body.reduce((max, row) => Math.max(max, visibleWidth(row[i]!)), visibleWidth(h)),
  );
  if (o.maxWidth !== undefined) fitColumns(widths, o.maxWidth);

  const alignAt = (i: number): "start" | "end" => o.align?.[i] ?? "start";
  const line = (cells: readonly string[], row?: number): string =>
    cells
      .map((cell, i) => {
        const w = widths[i]!;
        const plain = fitWidth(cell, w);
        const shown = row !== undefined && o.style && plain !== "" ? o.style(row, i, plain) : plain;
        return pad(plain, shown, w, alignAt(i));
      })
      .join(SEPARATOR)
      .replace(/\s+$/, "");

  const out: string[] = [];
  const headLine = line(head);
  out.push(o.ansi ? o.ansi.bold(headLine) : headLine);
  body.forEach((row, r) => out.push(line(row, r)));
  return out.join("\n");
}

export function renderKeyValues(
  pairs: readonly (readonly [string, string])[],
  ansi: Ansi = createAnsi(false),
  style?: (row: number, text: string) => string,
): string {
  const keyWidth = pairs.reduce((max, [key]) => Math.max(max, visibleWidth(clean(key))), 0);
  return pairs
    .map(([rawKey, rawValue], row) => {
      const key = clean(rawKey);
      const value = clean(rawValue);
      if (value === "") return ansi.dim(key);
      return ansi.dim(key) + " ".repeat(keyWidth - visibleWidth(key)) + SEPARATOR + (style ? style(row, value) : value);
    })
    .join("\n");
}
