import { type Ansi, createAnsi, visibleWidth } from "./ansi";

const SEPARATOR = "  ";
const ELLIPSIS = "…";

// Cells and values hold text from crawled pages: every control character
// (ESC included, so no escape sequence survives) becomes a space, which also
// keeps each cell on one line.
const CONTROL_PATTERN = /[\x00-\x1f\x7f-\x9f\u2028\u2029]/g;

function clean(text: string): string {
  return text.replace(CONTROL_PATTERN, " ");
}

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

function pad(text: string, width: number, align: "start" | "end"): string {
  const gap = " ".repeat(Math.max(0, width - visibleWidth(text)));
  return align === "end" ? gap + text : text + gap;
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
  o: { maxWidth?: number; align?: readonly ("start" | "end")[]; ansi?: Ansi } = {},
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
  const line = (cells: readonly string[]): string =>
    cells
      .map((cell, i) => {
        const w = widths[i]!;
        return pad(fitWidth(cell, w), w, alignAt(i));
      })
      .join(SEPARATOR)
      .replace(/\s+$/, "");

  const out: string[] = [];
  const headLine = line(head);
  out.push(o.ansi ? o.ansi.bold(headLine) : headLine);
  for (const row of body) out.push(line(row));
  return out.join("\n");
}

export function renderKeyValues(
  pairs: readonly (readonly [string, string])[],
  ansi: Ansi = createAnsi(false),
): string {
  const keyWidth = pairs.reduce((max, [key]) => Math.max(max, visibleWidth(clean(key))), 0);
  return pairs
    .map(([rawKey, rawValue]) => {
      const key = clean(rawKey);
      const value = clean(rawValue);
      if (value === "") return ansi.dim(key);
      return ansi.dim(key) + " ".repeat(keyWidth - visibleWidth(key)) + SEPARATOR + value;
    })
    .join("\n");
}
