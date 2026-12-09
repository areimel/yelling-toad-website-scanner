import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { crawlFileName, crawlFileSet, crawlIdOfFile, exportFileName, orphans } from "../../electron/features/crawl/crawlFilesCore";

const A = "0123456789abcdef";
const B = "fedcba9876543210";

describe("crawlFilesCore", () => {
  it("names the file of a valid id only", () => {
    expect(crawlFileName(A)).toBe(`${A}.db`);
    for (const bad of ["", "../etc/passwd", "0123456789ABCDEF", "0123456789abcde", `${A}0`, "0123456789abcdeg"]) {
      expect(() => crawlFileName(bad)).toThrow();
    }
  });

  it("lists the database and its companions", () => {
    expect(crawlFileSet("/d", A)).toEqual([join("/d", `${A}.db`), join("/d", `${A}.db-wal`), join("/d", `${A}.db-shm`)]);
  });

  it("reads the id back from a file name", () => {
    expect(crawlIdOfFile(`${A}.db`)).toBe(A);
    expect(crawlIdOfFile(`${A}.db-wal`)).toBe(A);
    expect(crawlIdOfFile(`${A}.db-shm`)).toBe(A);
    for (const bad of [`${A}.json`, `${A}.db.unreadable-1`, "x.db", `../${A}.db`]) expect(crawlIdOfFile(bad)).toBeNull();
  });

  it("builds a safe export name", () => {
    const now = new Date(2026, 11, 9, 15);
    expect(exportFileName("https://Example.com:8080/a", "titles", now)).toBe("example.com-8080-titles-2026-12-09.csv");
    expect(exportFileName("https://xn--bcher-kva.example/", "response", now)).toBe("xn--bcher-kva.example-response-2026-12-09.csv");
    expect(exportFileName("not a url", "internal", now)).toBe("crawl-internal-2026-12-09.csv");
    expect(exportFileName("https://a.com/", "../../x", now)).toBe("a.com-x-2026-12-09.csv");
  });

  it("finds missing and orphan files", () => {
    const files = [`${A}.db`, `${A}.db-wal`, `${B}.db`, `${B}.db-shm`, "notes.txt"];
    expect(orphans(files, [A])).toEqual({ missingFiles: [], orphanFiles: [`${B}.db`, `${B}.db-shm`] });
    expect(orphans([`${B}.db-wal`], [A, B])).toEqual({ missingFiles: [A, B], orphanFiles: [] });
  });
});
