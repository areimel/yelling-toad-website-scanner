import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseChangelog } from "../shared/changelog";
import { CHANGELOG } from "../renderer/utils/changelog";
import { noticeTitles } from "../renderer/utils/credits";

describe("parseChangelog", () => {
  it("reads versions, dates and bullet items, newest first as written", () => {
    const md = "# Changelog\n\n## 0.2.0 - 2026-11-16\n- One\n- Two\n\n## 0.1.0 - 2026-11-15\n* Three\n";
    expect(parseChangelog(md)).toEqual([
      { version: "0.2.0", date: "2026-11-16", headline: "Version 0.2.0", summary: "One", items: ["One", "Two"] },
      { version: "0.1.0", date: "2026-11-15", headline: "Version 0.1.0", summary: "Three", items: ["Three"] },
    ]);
  });

  it("is tolerant: no entries, junk, empty bullets and missing dates", () => {
    expect(parseChangelog("")).toEqual([]);
    expect(parseChangelog("just some text\n- stray bullet\n")).toEqual([]);
    expect(parseChangelog(null as unknown as string)).toEqual([]);
    expect(parseChangelog("## - 2026-01-01\n- no version\n## 1.0.0\n- a\n-  \n- b  \r\n")).toEqual([
      { version: "1.0.0", date: "", headline: "Version 1.0.0", summary: "a", items: ["a", "b"] },
    ]);
  });

  it("a headless `## ` line closes the previous entry", () => {
    expect(parseChangelog("## 1.0.0 - 2026-01-02\n- kept\n## - 2026-01-03\n- orphan\n")).toEqual([
      { version: "1.0.0", date: "2026-01-02", headline: "Version 1.0.0", summary: "kept", items: ["kept"] },
    ]);
  });

  it("ignores text before the first heading", () => {
    expect(parseChangelog("- orphan\n## 1.0.0 - 2026-01-02\n- kept\n")).toEqual([
      { version: "1.0.0", date: "2026-01-02", headline: "Version 1.0.0", summary: "kept", items: ["kept"] },
    ]);
  });

  it("reads a bold headline right after the heading, trimmed and without asterisks", () => {
    const md = "## 1.0.0 - 2026-01-02\n\n**  Big release  **\n\n- One\n";
    expect(parseChangelog(md)[0]).toMatchObject({ headline: "Big release", summary: "One" });
  });

  it("only the first non-empty line after the heading can be the headline", () => {
    const md = "## 1.0.0 - 2026-01-02\nPlain words first.\n**Not a headline**\n- One\n";
    expect(parseChangelog(md)[0]).toMatchObject({
      headline: "Version 1.0.0",
      summary: "Plain words first. **Not a headline**",
      items: ["One"],
    });
  });

  it("does not treat a line with two bold runs, or an empty bold, as a headline", () => {
    expect(parseChangelog("## 1.0.0 - 2026-01-02\n**a** and **b**\n")[0].headline).toBe("Version 1.0.0");
    expect(parseChangelog("## 1.0.0 - 2026-01-02\n****\n")[0].headline).toBe("Version 1.0.0");
  });

  it("joins the plain lines before the first bullet with spaces as the summary", () => {
    const md = "## 1.0.0 - 2026-01-02\nFirst line.\n\n  Second line.  \n- Item\nAfter the bullets.\n";
    expect(parseChangelog(md)[0]).toMatchObject({
      summary: "First line. Second line.",
      items: ["Item"],
    });
  });

  it("falls back to the first item, then to an empty summary", () => {
    expect(parseChangelog("## 1.0.0 - 2026-01-02\n- Only item\n")[0].summary).toBe("Only item");
    expect(parseChangelog("## 1.0.0 - 2026-01-02\n")[0]).toMatchObject({ summary: "", items: [] });
  });

  it("parses the real CHANGELOG.md", () => {
    const md = readFileSync(fileURLToPath(new URL("../CHANGELOG.md", import.meta.url)), "utf8");
    const entries = parseChangelog(md);
    expect(entries.length).toBeGreaterThanOrEqual(1);
    for (const entry of entries) expect(entry.items.length).toBeGreaterThan(0);
    expect(CHANGELOG).toEqual(entries);
    const first = entries.find((entry) => entry.version === "0.1.0");
    expect(first?.headline).toBe("First demo of Yelling Toad");
    expect(first?.summary).toBe(
      "A free desktop crawler for SEO audits: crawl a site, read its issues, inspect any URL and export CSV.",
    );
    expect(first?.items[0]).toMatch(/^First demo of Yelling Toad, /);
  });
});

describe("noticeTitles", () => {
  it("returns the ## heading texts only", () => {
    expect(noticeTitles("# Notices\n\n## FFmpeg\ntext\n### Sub\n## babu-video-player\n## Electron, Chromium, React\n")).toEqual([
      "FFmpeg",
      "babu-video-player",
      "Electron, Chromium, React",
    ]);
  });
});
