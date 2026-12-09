import { describe, expect, it } from "vitest";
import { createAnsi, stripAnsi, visibleWidth } from "../../cli/output/ansi";

describe("createAnsi", () => {
  it("returns the text unchanged when disabled", () => {
    const a = createAnsi(false);
    expect(a.bold("x")).toBe("x");
    expect(a.dim("x")).toBe("x");
    expect(a.red("x")).toBe("x");
    expect(a.yellow("x")).toBe("x");
    expect(a.green("x")).toBe("x");
    expect(a.cyan("x")).toBe("x");
  });

  it("wraps the text in standard SGR codes when enabled", () => {
    const a = createAnsi(true);
    expect(a.bold("x")).toBe("\x1b[1mx\x1b[22m");
    expect(a.dim("x")).toBe("\x1b[2mx\x1b[22m");
    expect(a.red("x")).toBe("\x1b[31mx\x1b[39m");
    expect(a.yellow("x")).toBe("\x1b[33mx\x1b[39m");
    expect(a.green("x")).toBe("\x1b[32mx\x1b[39m");
    expect(a.cyan("x")).toBe("\x1b[36mx\x1b[39m");
  });

  it("round-trips through stripAnsi", () => {
    const a = createAnsi(true);
    expect(stripAnsi(a.green("ok"))).toBe("ok");
  });
});

describe("stripAnsi", () => {
  it("removes CSI sequences and keeps the text", () => {
    expect(stripAnsi("\x1b[1;31mError\x1b[0m: boom")).toBe("Error: boom");
  });

  it("leaves plain text alone", () => {
    expect(stripAnsi("plain text [brackets]")).toBe("plain text [brackets]");
  });

  it("removes a lone CSI with no parameters", () => {
    expect(stripAnsi("a\x1b[Kb")).toBe("ab");
  });
});

describe("visibleWidth", () => {
  it("counts ASCII as one column per character", () => {
    expect(visibleWidth("hello")).toBe(5);
    expect(visibleWidth("")).toBe(0);
  });

  it("counts accented letters as one column", () => {
    expect(visibleWidth("café")).toBe(4);
    expect(visibleWidth("naïve")).toBe(5);
  });

  it("counts a combining mark as zero columns", () => {
    expect(visibleWidth("é")).toBe(1);
  });

  it("counts CJK and fullwidth characters as two columns", () => {
    expect(visibleWidth("日本")).toBe(4);
    expect(visibleWidth("ＡＢ")).toBe(4);
    expect(visibleWidth("a日b")).toBe(4);
  });

  it("counts emoji as two columns", () => {
    expect(visibleWidth("🚀")).toBe(2);
  });

  it("ignores ANSI escape sequences", () => {
    expect(visibleWidth("\x1b[31mred\x1b[39m")).toBe(3);
    expect(visibleWidth(createAnsi(true).bold("日本"))).toBe(4);
  });
});
