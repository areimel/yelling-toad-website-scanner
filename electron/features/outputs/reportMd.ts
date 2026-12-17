// The crawl report as Markdown. Every crawled string is escaped. Pure; never imports electron.
import { SEVERITIES } from "../../../shared/crawl/issues";
import { formatCount } from "../../../shared/format";
import { mdEscape } from "./escape";
import type { ReportModel } from "./outputModel";

const iso = (ms: number | null): string => (ms === null ? "unknown" : new Date(ms).toISOString());

export function writeReportMd(m: ReportModel): string {
  const f = m.facts;
  const host = (() => { try { return new URL(f.siteOrigin).host; } catch { return f.siteOrigin; } })();
  const out: string[] = [`# Crawl report: ${mdEscape(host)}`, "", `Generated ${iso(m.generatedAt)}.`, ""];
  out.push("## Summary", "");
  out.push(`- Start address: ${mdEscape(f.startUrl)}`, `- Mode: ${f.mode}`, `- Status: ${f.status}`);
  out.push(`- Started: ${iso(f.startedAt)}`, `- Finished: ${iso(f.finishedAt)}`);
  out.push(`- Addresses found: ${formatCount(m.totals.discovered)}`, `- Internal pages crawled: ${formatCount(m.totals.internal)}`);
  out.push(`- External addresses checked: ${formatCount(m.totals.external)}`);
  out.push(`- Indexable pages: ${formatCount(m.indexable.yes)} of ${formatCount(m.indexable.yes + m.indexable.no)}`);
  if (m.statusClasses.length > 0) out.push(`- Response codes: ${m.statusClasses.map((c) => `${c.cls === "none" ? "no response" : c.cls} ${formatCount(c.count)}`).join(", ")}`);
  out.push("", "## Issues", "");
  if (m.issues.length === 0) out.push("No issues found.", "");
  for (const sev of SEVERITIES) {
    const list = m.issues.filter((i) => i.severity === sev.id);
    if (list.length === 0) continue;
    out.push(`### ${sev.label} (${formatCount(list.reduce((a, i) => a + i.count, 0))})`, "");
    for (const i of list) {
      out.push(`- **${mdEscape(i.label)}**: ${formatCount(i.count)}`);
      for (const u of i.examples) out.push(`  - ${mdEscape(u)}`);
    }
    out.push("");
  }
  out.push("## Pages with the most issues", "");
  if (m.topPages.length === 0) out.push("None.");
  m.topPages.forEach((p, k) => out.push(`${k + 1}. ${mdEscape(p.url)}: ${formatCount(p.issueCount)} ${p.issueCount === 1 ? "issue" : "issues"}, ${formatCount(p.errors)} ${p.errors === 1 ? "error" : "errors"}`));
  out.push("");
  if (m.sitemapFiles.length > 0) {
    out.push("## Sitemap", "", ...m.sitemapFiles.map((s) => `- ${mdEscape(s)}`));
    if (m.otherOriginPages > 0) out.push("", `${formatCount(m.otherOriginPages)} pages on other origins are not in sitemap.xml.`);
    out.push("");
  }
  return `${out.join("\n")}\n`;
}
