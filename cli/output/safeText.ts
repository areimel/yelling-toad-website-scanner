// Crawled text is hostile: a page title could carry escape sequences that move the cursor, recolour or retitle the
// terminal. Every crawled string printed in human mode goes through safeText. (JSON mode needs nothing: JSON.stringify
// escapes control characters.)

/** C0 controls (tab and newline included: a cell is one line), DEL, C1 controls, and the line/paragraph separators. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;

/** `s` with every control character replaced by a space, safe to print on a terminal. */
export function safeText(s: string): string {
  return s.replace(CONTROL, " ");
}
