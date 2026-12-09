import { CRAWL_LIMITS, CRAWL_USER_AGENT_MAX, defaultCrawlSettings, type CrawlSettings } from "../../shared/crawl/crawlSettings";

export type NumericCrawlKey = keyof typeof CRAWL_LIMITS;

/** Clamps a whole number into the key's allowed range. */
export function clampCrawl(key: NumericCrawlKey, n: number): number {
  const { min, max } = CRAWL_LIMITS[key];
  return Math.min(max, Math.max(min, Math.round(n)));
}

/**
 * What typing `text` into a numeric field means: the clamped number, or null when it is not a number
 * (the field then goes back to the saved value). An empty field is not a number.
 */
export function parseCrawlNumber(key: NumericCrawlKey, text: string): number | null {
  const t = text.trim();
  if (t === "" || !/^-?\d+(\.\d+)?$/.test(t)) return null;
  return clampCrawl(key, Number(t));
}

/** "From 1 to 20", or "0 means no limit, up to 1,000" for the keys where 0 switches the limit off. */
export function rangeHint(key: NumericCrawlKey, zeroMeansNone = false): string {
  const { min, max } = CRAWL_LIMITS[key];
  const top = max.toLocaleString("en-US");
  return zeroMeansNone ? `0 means no limit, otherwise up to ${top}.` : `From ${min.toLocaleString("en-US")} to ${top}.`;
}

/** The text a user agent field saves: trimmed and cut to the limit; null (keep the saved one) when empty. */
export function parseUserAgent(text: string): string | null {
  const t = text.trim().slice(0, CRAWL_USER_AGENT_MAX).trim();
  return t === "" ? null : t;
}

/** True when any crawl setting differs from its default. */
export function crawlSettingsChanged(s: CrawlSettings): boolean {
  const d = defaultCrawlSettings();
  return (Object.keys(d) as (keyof CrawlSettings)[]).some((k) => s[k] !== d[k]);
}
