// Small pure helpers for htmlExtract.ts: text collapsing, word counting, and the parsers for rel, robots,
// srcset and meta refresh values. No htmlparser2 and no electron here.

/** Longest anchor text kept (the ExtractedLink contract says 200). */
export const ANCHOR_TEXT_MAX = 200;

/** Collapse every run of whitespace to one space and trim. */
export function collapse(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/** Cut to `max` UTF-16 units without leaving half of a surrogate pair at the end. */
export function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  let out = s.slice(0, max);
  const last = out.charCodeAt(out.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) out = out.slice(0, -1);
  return out;
}

/** Lowercased, de-duplicated whitespace-separated tokens (rel values). */
export function relTokens(value: string | undefined): string[] {
  if (!value) return [];
  return [...new Set(value.slice(0, 200).toLowerCase().split(/\s+/).filter(Boolean))];
}

/** Lowercased, trimmed, de-duplicated comma-separated tokens (meta robots). */
export function robotsTokens(value: string): string[] {
  return [...new Set(value.toLowerCase().split(",").map((t) => t.trim()).filter(Boolean))];
}

/** The first whitespace-delimited token, found by scanning (no regex, no copy of the rest of a huge value). */
function firstToken(s: string): string {
  let start = 0;
  while (start < s.length && /\s/.test(s[start])) start++;
  let end = start;
  while (end < s.length && !/\s/.test(s[end])) end++;
  return s.slice(start, end);
}

/** The URL of the first srcset candidate ("a.png 1x, b.png 2x" gives "a.png"), or null. */
export function firstSrcsetUrl(srcset: string | undefined): string | null {
  if (!srcset) return null;
  const token = firstToken(srcset);
  let end = token.length;
  while (end > 0 && token.charCodeAt(end - 1) === 44) end--;     // trailing commas
  const url = token.slice(0, end);
  return url === "" ? null : url;
}

/**
 * Parse a meta refresh `content`: "5", "5; url=/x", "0;URL='x'", "3, url=x", "2; /x".
 * Returns null when there is no leading number. `url` is the raw (unresolved) target, or null when absent.
 */
export function parseRefresh(content: string): { seconds: number; url: string | null } | null {
  const m = /^\s*(\d+(?:\.\d*)?|\.\d+)\s*(?:[;,\s]\s*(?:url\s*=\s*)?([\s\S]*))?$/i.exec(content);
  if (!m) return null;
  const seconds = Math.floor(Number(m[1]));
  let url = (m[2] ?? "").trim();
  const q = url[0];
  if (q === "'" || q === '"') {
    const end = url.indexOf(q, 1);
    url = end === -1 ? url.slice(1) : url.slice(1, end);
    url = url.trim();
  }
  return { seconds: Number.isFinite(seconds) ? seconds : 0, url: url === "" ? null : url };
}

/** Elements that do not break a word when they open or close ("<b>S</b>ome" stays one word). */
export const INLINE_TAGS: ReadonlySet<string> = new Set([
  "a", "abbr", "b", "bdi", "bdo", "big", "cite", "code", "data", "del", "dfn", "em", "font", "i", "ins", "kbd",
  "label", "mark", "q", "s", "small", "span", "strong", "sub", "sup", "time", "tt", "u", "var",
]);

// Letters, numbers and combining marks, with internal apostrophes or hyphens ("don't", "well-known").
const WORD = /[\p{L}\p{N}\p{M}]+(?:['’‐‑-][\p{L}\p{N}\p{M}]+)*/gu;

const JOINER = /['\u2019\u2010\u2011-]/;

/**
 * Streaming word counter. Text arrives in pieces (htmlparser2 splits at entities, so "it&#39;s" is "it", "'", "s");
 * a word that touches the end of a piece may continue in the next one. Only a tiny state is kept between pieces
 * (never the word itself, so one huge word split into a million pieces stays linear): 0 the last piece did not end
 * in a word, 1 it ended inside a word (already counted), 2 it ended in a word plus one joiner ("don'"). A run of
 * CJK characters counts as one word (there are no spaces to split on).
 */
export class WordCounter {
  count = 0;
  private open: 0 | 1 | 2 = 0;

  add(text: string): void {
    if (text === "") return;
    const joinerFirst = this.open === 1 && JOINER.test(text[0]);
    const continuesAt = this.open === 0 ? -1 : joinerFirst ? 1 : 0;
    let lastEnd = -1;
    let first = true;
    for (const m of text.matchAll(WORD)) {
      this.count++;
      if (first && m.index === continuesAt) this.count--;   // the same word as the one ending the previous piece
      first = false;
      lastEnd = m.index + m[0].length;
    }
    if (lastEnd === text.length) this.open = 1;
    else if (lastEnd >= 0 && lastEnd === text.length - 1 && JOINER.test(text[lastEnd])) this.open = 2;
    else if (lastEnd < 0 && this.open === 1 && text.length === 1 && joinerFirst) this.open = 2;
    else this.open = 0;
  }

  /** A block-level element opened or closed: a word in progress is complete (it is already counted). */
  boundary(): void {
    this.open = 0;
  }
}
