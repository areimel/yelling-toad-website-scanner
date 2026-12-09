// HTML to PageFacts with htmlparser2's streaming Parser (SAX callbacks, no DOM). Pure: no electron, no I/O.
// The caller passes the URL resolver (urlNorm.ts normalizeUrl) so this file stays free of URL policy.
//
// Decisions:
// - <base href>: the first one with a non-empty href wins, wherever it is; hrefs are resolved at the end so a
//   late <base> still applies to every link.
// - Titles count only before the body starts (a <title> in <svg> or in the body is ignored).
// - h1 and h2 always give one entry per element, "" when the element is empty (present but empty is not missing).
//   An unclosed heading ends when the next heading opens or the document ends.
// - Anchor text and headings fall back to the alt of the first non-empty image inside. Anchor text is clipped to
//   ANCHOR_TEXT_MAX; heading and title text is clipped to 2000 characters so an unclosed tag cannot swallow a page.
// - A nested <a> closes the open one (as browsers do). Links are kept in document order, duplicates included.
// - `nofollow` on a link comes from its own rel only; the page-level meta robots is in PageFacts.metaRobots.

import { Parser } from "htmlparser2";
import type { ExtractedLink, PageFacts } from "../../shared/crawl/facts";
import {
  ANCHOR_TEXT_MAX, INLINE_TAGS, WordCounter, clip, collapse, firstSrcsetUrl, parseRefresh, relTokens, robotsTokens,
} from "./htmlText";

export type Resolver = (raw: string, base: string) => string | null;

const TEXT_MAX = 2000;
/** Links kept per page; the rest are counted and dropped so a 10 MB page of anchors cannot exhaust the worker. */
export const MAX_LINKS_PER_PAGE = 20000;
const DESC_MAX = 10000;               // storage clips to 2000 but keeps this length for desc_len
const LANG_MAX = 35;
const ROBOTS_TOKEN_MAX = 50;
const ROBOTS_TOKENS_MAX = 20;
const ALT_MAX = 500;
const RAW_URL_MAX = 4096;             // a longer href is never resolved (urlNorm refuses it), so it is not even kept
const LIST_MAX = 100;                 // entries kept of titles, descriptions, headings and canonicals
const RAW_CHUNK_MAX = 4000;           // stop collecting raw text for one anchor or heading past this
const SKIP_TAGS = new Set(["script", "style", "noscript", "template", "svg", "title"]);
const HEAD_TAGS = new Set(["html", "head", "meta", "link", "title", "base", "script", "style", "noscript", "template"]);

type LinkType = ExtractedLink["type"];
interface RawLink { raw: string; rel: string[]; nofollow: boolean; text: string; type: LinkType; alt: string | null }
interface Collector { chunks: string[]; len: number; imgAlt: string | null }
interface OpenAnchor extends Collector { link: RawLink }
interface OpenHeading extends Collector { level: number }

const newCollector = (): Collector => ({ chunks: [], len: 0, imgAlt: null });

function collect(c: Collector, text: string): void {
  if (c.len >= RAW_CHUNK_MAX) return;
  const piece = text.length > RAW_CHUNK_MAX ? text.slice(0, RAW_CHUNK_MAX) : text;
  c.chunks.push(piece);
  c.len += piece.length;
}

function textOf(c: Collector, max: number): string {
  const text = collapse(c.chunks.join(""));
  return clip(text !== "" ? text : collapse(c.imgAlt ?? ""), max);
}

/** Extract the SEO-relevant facts from one HTML document. Never throws; on an unexpected error it returns what it has. */
export function extractPage(html: string, pageUrl: string, resolve: Resolver): PageFacts {
  return extractPageEx(html, pageUrl, resolve).facts;
}

/** As extractPage, plus how many links were dropped past MAX_LINKS_PER_PAGE (PageFacts itself is unchanged). */
export function extractPageEx(html: string, pageUrl: string, resolve: Resolver): { facts: PageFacts; droppedLinks: number } {
  let droppedLinks = 0;
  const titles: string[] = [];
  const descriptions: string[] = [];
  const h1: string[] = [];
  const h2: string[] = [];
  const metaRobots = new Set<string>();
  const rawCanonicals: string[] = [];
  const links: RawLink[] = [];
  let lang: string | null = null;
  let sawHtml = false;
  let rawBase: string | null = null;
  let refresh: { seconds: number; url: string | null } | null = null;

  let inBody = false;
  let skip = 0;
  let svg = 0;
  let title: Collector | null = null;
  let anchor: OpenAnchor | null = null;
  let heading: OpenHeading | null = null;
  const words = new WordCounter();

  const closeAnchor = (): void => {
    if (!anchor) return;
    anchor.link.text = textOf(anchor, ANCHOR_TEXT_MAX);
    anchor = null;
  };
  const closeHeading = (): void => {
    if (!heading) return;
    const text = textOf(heading, TEXT_MAX);
    if (heading.level === 1) { if (h1.length < LIST_MAX) h1.push(text); }
    else if (heading.level === 2 && h2.length < LIST_MAX) h2.push(text);
    heading = null;
  };
  const closeTitle = (): void => {
    if (!title) return;
    const text = textOf(title, TEXT_MAX);
    if (text !== "" && titles.length < LIST_MAX) titles.push(text);
    title = null;
  };

  const addLink = (type: LinkType, raw: string | undefined, rel: string[] = [], alt: string | null = null): RawLink | null => {
    if (raw === undefined || raw.length > RAW_URL_MAX) return null;
    if (links.length >= MAX_LINKS_PER_PAGE) { droppedLinks++; return null; }
    const link: RawLink = { raw: raw.trim(), rel, nofollow: rel.includes("nofollow"), text: "", type, alt };
    links.push(link);
    return link;
  };

  const onMeta = (a: Record<string, string>): void => {
    const name = (a.name ?? "").trim().toLowerCase();
    const content = a.content ?? "";
    if (name === "description") {
      const d = clip(collapse(clip(content, DESC_MAX * 2)), DESC_MAX);
      if (d !== "" && descriptions.length < LIST_MAX) descriptions.push(d);
    } else if (name === "robots" || name === "yellingtoad") {
      for (const t of robotsTokens(clip(content, ROBOTS_TOKEN_MAX * ROBOTS_TOKENS_MAX * 2))) {
        if (metaRobots.size >= ROBOTS_TOKENS_MAX) break;
        metaRobots.add(clip(t, ROBOTS_TOKEN_MAX));
      }
    }
    if (!refresh && (a["http-equiv"] ?? "").trim().toLowerCase() === "refresh") refresh = parseRefresh(content);
  };

  const parser = new Parser({
    onopentag(name, a) {
      if (!INLINE_TAGS.has(name)) words.boundary();
      if (!inBody && skip === 0 && !HEAD_TAGS.has(name)) inBody = true;
      if (name === "svg") svg++;
      if (SKIP_TAGS.has(name)) skip++;

      switch (name) {
        case "html":
          if (!sawHtml) {
            sawHtml = true;
            lang = clip((a.lang ?? "").slice(0, 200).trim(), LANG_MAX) || null;
          }
          break;
        case "base":
          if (rawBase === null && (a.href ?? "").trim() !== "" && a.href.length <= RAW_URL_MAX) rawBase = a.href.trim();
          break;
        case "title":
          if (!inBody && svg === 0 && !title) title = newCollector();
          break;
        case "meta":
          onMeta(a);
          break;
        case "a":
        case "area": {
          if (name === "a") closeAnchor();
          const link = addLink("a", a.href, relTokens(a.rel));
          if (link && name === "a") anchor = { ...newCollector(), link };
          break;
        }
        case "img": {
          const src = a.src !== undefined && a.src.trim() !== "" ? a.src : firstSrcsetUrl(a.srcset) ?? undefined;
          const alt = a.alt;
          addLink("img", src, [], alt === undefined ? null : clip(alt, ALT_MAX));
          const text = collapse(alt ?? "");
          if (text !== "") {
            if (anchor && anchor.imgAlt === null) anchor.imgAlt = text;
            if (heading && heading.imgAlt === null) heading.imgAlt = text;
          }
          break;
        }
        case "link": {
          const rel = relTokens(a.rel);
          if (rel.includes("canonical") && a.href !== undefined && a.href.length <= RAW_URL_MAX && rawCanonicals.length < LIST_MAX) rawCanonicals.push(a.href.trim());
          if (rel.includes("stylesheet") && (a.href ?? "").trim() !== "") addLink("css", a.href, rel);
          break;
        }
        case "script":
          if ((a.src ?? "").trim() !== "") addLink("js", a.src);
          break;
        case "iframe":
          if ((a.src ?? "").trim() !== "") addLink("iframe", a.src);
          break;
        default:
          if (/^h[1-6]$/.test(name)) {
            closeHeading();
            heading = { ...newCollector(), level: Number(name[1]) };
          }
      }
    },
    ontext(data) {
      if (title) {
        collect(title, data);
        return;
      }
      if (skip > 0) return;
      if (!inBody) {
        if (data.trim() === "") return;
        inBody = true;       // stray text before any element (a fragment): treat it as body text
      }
      words.add(data);
      if (anchor) collect(anchor, data);
      if (heading) collect(heading, data);
    },
    onclosetag(name) {
      if (!INLINE_TAGS.has(name)) words.boundary();
      if (name === "title") closeTitle();
      if (name === "a") closeAnchor();
      if (/^h[1-6]$/.test(name)) closeHeading();
      if (SKIP_TAGS.has(name) && skip > 0) skip--;
      if (name === "svg" && svg > 0) svg--;
    },
  }, { decodeEntities: true });

  try {
    parser.write(html);
    parser.end();
  } catch {
    // Malformed input must not stop the crawl: keep what was found so far.
  }
  closeTitle();
  closeAnchor();
  closeHeading();
  words.boundary();

  // Resolve at the end so a <base> found after some links still applies to them.
  let base = pageUrl;
  let baseHref: string | null = null;
  if (rawBase !== null) {
    const resolved = safeResolve(resolve, rawBase, pageUrl);
    if (resolved) {
      base = resolved;
      baseHref = resolved;
    }
  }

  const out: ExtractedLink[] = [];
  for (const l of links) {
    const href = safeResolve(resolve, l.raw, base);
    if (href !== null) out.push({ href, rel: l.rel, nofollow: l.nofollow, text: l.text, type: l.type, alt: l.alt });
  }
  const canonicals = [...new Set(rawCanonicals.map((c) => safeResolve(resolve, c, base)).filter((c): c is string => c !== null))];
  const refreshOut = refresh as { seconds: number; url: string | null } | null;

  const facts: PageFacts = {
    titles, descriptions, h1, h2, canonicals,
    metaRobots: [...metaRobots],
    lang,
    wordCount: words.count,
    links: out,
    metaRefresh: refreshOut ? { seconds: refreshOut.seconds, url: refreshOut.url === null ? null : safeResolve(resolve, refreshOut.url, base) } : null,
    baseHref,
  };
  return { facts, droppedLinks };
}

function safeResolve(resolve: Resolver, raw: string, base: string): string | null {
  try {
    return resolve(raw, base);
  } catch {
    return null;
  }
}
