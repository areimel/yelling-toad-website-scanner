import { describe, expect, it } from "vitest";
import { defaultCrawlSettings } from "../../shared/crawl/crawlSettings";
import { FETCH_CLASSES } from "../../shared/crawl/fetchTypes";
import { EXTENSIONS_HINT, extensionsCommit, FETCH_TYPE_BOXES } from "../../renderer/components/crawl/fetchTypesModel";

describe("fetch type boxes", () => {
  it("has one box per class, in order, with unique labels and hints", () => {
    expect(FETCH_TYPE_BOXES.map((b) => b.cls)).toEqual([...FETCH_CLASSES]);
    expect(new Set(FETCH_TYPE_BOXES.map((b) => b.label)).size).toBe(FETCH_CLASSES.length);
    expect(new Set(FETCH_TYPE_BOXES.map((b) => b.hint)).size).toBe(FETCH_CLASSES.length);
  });
  it("points at real crawl settings that default to off", () => {
    const d = defaultCrawlSettings() as unknown as Record<string, unknown>;
    for (const b of FETCH_TYPE_BOXES) expect(d[b.key]).toBe(false);
  });
  it("names the boxes as the page shows them", () => {
    expect(FETCH_TYPE_BOXES.map((b) => b.label)).toEqual(["PDFs", "Images", "CSS", "JS", "Videos", "Fonts"]);
    expect(EXTENSIONS_HINT).toContain("zip, docx");
  });
});

describe("extensionsCommit", () => {
  it("returns null when nothing changes", () => {
    expect(extensionsCommit("zip", "zip")).toBeNull();
    expect(extensionsCommit("zip,docx", "zip, docx")).toBeNull();
    expect(extensionsCommit("", "")).toBeNull();
  });
  it("returns the canonical text otherwise", () => {
    expect(extensionsCommit(" ZIP, .docx", "")).toBe("zip, docx");
    expect(extensionsCommit("", "zip")).toBe("");
  });
});
