import { cleanExtensions, FETCH_CLASSES, type FetchClass } from "../../../shared/crawl/fetchTypes";
import { FETCH_CLASS_LABELS } from "../../../shared/crawl/labels";
import type { CrawlSettings } from "../../../shared/crawl/crawlSettings";

type FetchKey = "crawlPdfs" | "crawlImages" | "crawlCss" | "crawlJs" | "crawlVideos" | "crawlFonts";

/** The setting behind each class; exhaustive, so a new class fails the typecheck until it has one. */
const KEY_OF_CLASS: Record<FetchClass, FetchKey & keyof CrawlSettings> = {
  pdf: "crawlPdfs", image: "crawlImages", css: "crawlCss", js: "crawlJs", video: "crawlVideos", font: "crawlFonts",
};

const HINT_OF_CLASS: Record<FetchClass, string> = {
  pdf: "Fetch PDF files that a page links to.",
  image: "Fetch image files. Needed for the large image check.",
  css: "Fetch stylesheets that a page links to.",
  js: "Fetch script files that a page links to.",
  video: "Fetch video files that a page links to.",
  font: "Fetch font files that a page links to.",
};

export interface FetchTypeBox { cls: FetchClass; key: FetchKey; label: string; hint: string }

export const FETCH_TYPE_BOXES: readonly FetchTypeBox[] = FETCH_CLASSES.map((cls) => ({
  cls, key: KEY_OF_CLASS[cls], label: FETCH_CLASS_LABELS[cls], hint: HINT_OF_CLASS[cls],
}));

export const EXTENSIONS_HINT = "Comma separated, for example zip, docx";

/** The canonical text to save for an edited draft, or null when saving it would change nothing. */
export function extensionsCommit(draft: string, saved: string): string | null {
  const clean = cleanExtensions(draft);
  return clean === saved ? null : clean;
}
