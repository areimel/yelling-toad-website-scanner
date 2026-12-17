// The XML sitemap (sitemaps.org 0.9), split into parts with an index when a limit is passed. Pure; never imports electron.
import type { SitemapPage } from "./outputModel";
import { xmlEscape } from "./escape";

export const XML_LIMITS = { maxUrls: 50_000, maxBytes: 52_428_800 };
const NS = "http://www.sitemaps.org/schemas/sitemap/0.9";
const DECL = '<?xml version="1.0" encoding="UTF-8"?>\n';
const open = (tag: string): string => `${DECL}<${tag} xmlns="${NS}">\n`;

function entry(p: SitemapPage): string {
  const mod = p.lastModified === null ? "" : `<lastmod>${xmlEscape(p.lastModified)}</lastmod>`;
  return `<url><loc>${xmlEscape(p.url)}</loc>${mod}</url>\n`;
}

export function writeSitemapXml(pages: SitemapPage[], origin: string, limits = XML_LIMITS): { name: string; text: string }[] {
  const head = open("urlset");
  const foot = "</urlset>\n";
  const parts: string[] = [];
  let body = "";
  let n = 0;
  let bytes = Buffer.byteLength(head + foot);
  for (const p of pages) {
    const e = entry(p);
    const size = Buffer.byteLength(e);
    if (n > 0 && (n >= limits.maxUrls || bytes + size > limits.maxBytes)) {
      parts.push(head + body + foot);
      body = ""; n = 0; bytes = Buffer.byteLength(head + foot);
    }
    body += e; n++; bytes += size;
  }
  if (n > 0 || parts.length === 0) parts.push(head + body + foot);
  if (parts.length === 1) return [{ name: "sitemap.xml", text: parts[0] ?? "" }];
  const files = parts.map((text, k) => ({ name: `sitemap-${k + 1}.xml`, text }));
  const index = files.map((f) => `<sitemap><loc>${xmlEscape(`${origin}/${f.name}`)}</loc></sitemap>\n`).join("");
  return [...files, { name: "sitemap.xml", text: `${open("sitemapindex")}${index}</sitemapindex>\n` }];
}
