import { describe, expect, it } from "vitest";
import { CSV_BOM, csvCell, csvLine } from "../../electron/features/crawl/csvCore";

describe("csvCore", () => {
  it("writes plain values, numbers and null", () => {
    expect(csvCell("abc")).toBe("abc");
    expect(csvCell(42)).toBe("42");
    expect(csvCell(-3)).toBe("-3");
    expect(csvCell(0)).toBe("0");
    expect(csvCell(null)).toBe("");
  });

  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("a\nb")).toBe('"a\nb"');
  });

  it("stops formula injection in strings only", () => {
    for (const s of ["=1+1", "+1", "-1", "@SUM(A1)", "\tx"]) expect(csvCell(s)).toBe(`'${s}`);
    expect(csvCell("\rx")).toBe(`"'\rx"`);
    expect(csvCell("=A,B")).toBe(`"'=A,B"`);
    expect(csvCell("a=b")).toBe("a=b");
  });

  it("ends a line with CRLF", () => {
    expect(csvLine(["a", 1, null, "x,y"])).toBe('a,1,,"x,y"\r\n');
    expect(CSV_BOM).toBe("﻿");
  });
});
