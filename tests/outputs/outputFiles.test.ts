import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sweepTempFiles, writeBinaryAtomic } from "../../electron/features/outputs/outputFiles";

describe("output files", () => {
  it("writes bytes atomically, replacing a file, and leaves no temp file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "yt-outfiles-"));
    const target = join(dir, "report.pdf");
    await writeBinaryAtomic(target, Buffer.from("%PDF-1"));
    await writeBinaryAtomic(target, Buffer.from("%PDF-2"));
    expect(readFileSync(target, "utf8")).toBe("%PDF-2");
    expect(readdirSync(dir)).toEqual(["report.pdf"]);
  });
  it("cleans up and rethrows when the folder is missing", async () => {
    const dir = join(mkdtempSync(join(tmpdir(), "yt-outfiles-")), "none");
    await expect(writeBinaryAtomic(join(dir, "a.pdf"), Buffer.from("x"))).rejects.toThrow();
    expect(existsSync(dir)).toBe(false);
  });
  it("sweeps only temp files", async () => {
    const dir = mkdtempSync(join(tmpdir(), "yt-outfiles-"));
    writeFileSync(join(dir, "sitemap.xml.ab12.tmp"), "x");
    writeFileSync(join(dir, "sitemap.xml"), "x");
    await sweepTempFiles(dir);
    await sweepTempFiles(join(dir, "missing"));
    expect(readdirSync(dir)).toEqual(["sitemap.xml"]);
  });
});
