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
  return [...new Set(value.toLowerCase().split(/\s+/).filter(Boolean))];
}

/** Lowercased, trimmed, de-duplicated comma-separated tokens (meta robots). */
export function robotsTokens(value: string): string[] {
  return [...new Set(value.toLowerCase().split(",").map((t) => t.trim()).filter(Boolean))];
}

/** The URL of the first srcset candidate ("a.png 1x, b.png 2x" gives "a.png"), or null. */
export function firstSrcsetUrl(srcset: string | undefined): string | null {
  if (!srcset) return null;
  const token = srcset.trim().split(/\s+/)[0] ?? "";
  const url = token.replace(/,+$/, "");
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

/**
 * Streaming word counter. Text arrives in pieces (htmlparser2 splits at entities); a word that touches the end
 * of a piece is held back until the next piece or `boundary()`, so "it&#39;s" is one word. A run of CJK
 * characters counts as one word (there are no spaces to split on).
 */
export class WordCounter {
  count = 0;
  private held = "";

  add(text: string): void {
    const s = this.held + text;
    this.held = "";
    let lastEnd = -1;
    let lastStart = -1;
    for (const m of s.matchAll(WORD)) {
      this.count++;
      lastStart = m.index;
      lastEnd = m.index + m[0].length;
    }
    const joiner = lastEnd >= 0 && s.length === lastEnd + 1 && /['\u2019\u2010\u2011-]/.test(s[lastEnd]);
    if ((lastEnd === s.length || joiner) && lastStart >= 0) {
      this.count--;
      this.held = s.slice(lastStart);
    }
  }

  /** A block-level element opened or closed: the held word, if any, is complete. */
  boundary(): void {
    if (this.held !== "") {
      this.held = "";
      this.count++;
    }
  }
}
