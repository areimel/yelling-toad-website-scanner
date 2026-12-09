import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Cell } from "../../shared/crawl/types";
import { CSV_BOM } from "../../electron/features/crawl/csvCore";
import { CHUNK_ROWS, writeCsv, writeCsvFile, writeFileAtomic } from "../../electron/features/crawl/csvWrite";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "csvwrite-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe("writeCsv", () => {
  it("writes BOM, header and rows to a sink", async () => {
    const chunks: string[] = [];
    const n = await writeCsv((c) => { chunks.push(c); }, ["a", "b"], [["x", 1], [null, "=1+1"]]);
    expect(n).toBe(2);
    expect(chunks.join("")).toBe(`${CSV_BOM}a,b\r\nx,1\r\n,'=1+1\r\n`);
  });

  it("flushes every 2000 rows", async () => {
    const chunks: string[] = [];
    const rows: Cell[][] = Array.from({ length: 4500 }, (_, i) => [i]);
    expect(await writeCsv((c) => { chunks.push(c); }, ["n"], rows)).toBe(4500);
    expect(chunks).toHaveLength(3);
  });

  it("writes only the header for no rows", async () => {
    const chunks: string[] = [];
    expect(await writeCsv((c) => { chunks.push(c); }, ["h"], [])).toBe(0);
    expect(chunks).toEqual([`${CSV_BOM}h\r\n`]);
  });
});

describe("writeCsvFile", () => {
  it("writes the file with CRLF lines and leaves no temp file", async () => {
    const target = join(dir, "out.csv");
    expect(await writeCsvFile(target, ["url", "title"], [["/a", "A, B"], ["/b", "-x"]])).toBe(2);
    expect(readFileSync(target, "utf8")).toBe(`${CSV_BOM}url,title\r\n/a,"A, B"\r\n/b,'-x\r\n`);
    expect(readdirSync(dir)).toEqual(["out.csv"]);
  });

  it("handles more than 2000 rows", async () => {
    const target = join(dir, "big.csv");
    const rows: Cell[][] = Array.from({ length: 5001 }, (_, i) => [i, `r${i}`]);
    expect(await writeCsvFile(target, ["i", "s"], rows)).toBe(5001);
    const lines = readFileSync(target, "utf8").split("\r\n");
    expect(lines).toHaveLength(5003);
    expect(lines[5001]).toBe("5000,r5000");
    expect(readdirSync(dir)).toEqual(["big.csv"]);
  });

  it("throws the message, warns and leaves nothing when the folder is missing", async () => {
    const warn = vi.fn();
    const target = join(dir, "missing", "out.csv");
    await expect(writeCsvFile(target, ["a"], [["x"]], warn))
      .rejects.toThrow("Could not save the CSV file. Check that the folder is writable and has enough space.");
    expect(warn).toHaveBeenCalledOnce();
    expect(readdirSync(dir)).toEqual([]);
  });

  it("removes the temp file when the rows throw", async () => {
    const target = join(dir, "out.csv");
    function* bad(): Generator<Cell[]> { yield ["a"]; throw new Error("boom"); }
    await expect(writeCsvFile(target, ["h"], bad())).rejects.toThrow("Could not save the CSV file");
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe("writeFileAtomic", () => {
  it("writes through the sink, renames, and returns the count", async () => {
    const target = join(dir, "a.txt");
    const n = await writeFileAtomic(target, async (sink) => { await sink("he"); await sink("llo"); return 5; });
    expect(n).toBe(5);
    expect(readFileSync(target, "utf8")).toBe("hello");
    expect(readdirSync(dir)).toEqual(["a.txt"]);
  });
  it("rethrows the original error and removes the temp file", async () => {
    const target = join(dir, "a.txt");
    const boom = new Error("boom");
    await expect(writeFileAtomic(target, async (sink) => { await sink("x"); throw boom; })).rejects.toBe(boom);
    expect(readdirSync(dir)).toEqual([]);
  });
  it("keeps an existing target when the write fails, and rethrows the system error for a missing folder", async () => {
    const target = join(dir, "a.txt");
    await writeFileAtomic(target, async (sink) => { await sink("old"); return 1; });
    await expect(writeFileAtomic(target, async () => { throw new Error("no"); })).rejects.toThrow("no");
    expect(readFileSync(target, "utf8")).toBe("old");
    await expect(writeFileAtomic(join(dir, "nope", "x"), async () => 0)).rejects.toMatchObject({ code: "ENOENT" });
  });
  it("exports the chunk size", () => { expect(CHUNK_ROWS).toBe(2000); });
});
