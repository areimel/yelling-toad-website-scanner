import { describe, expect, it } from "vitest";
import { createAnsi, stripAnsi, visibleWidth } from "../../cli/output/ansi";
import { renderKeyValues, renderTable } from "../../cli/output/table";

describe("renderTable", () => {
  it("aligns columns with two spaces and no trailing spaces", () => {
    const out = renderTable(["URL", "Status"], [
      ["https://a.example/", "200"],
      ["https://b.example/long", "404"],
    ]);
    expect(out).toBe(
      [
        "URL                     Status",
        "https://a.example/      200",
        "https://b.example/long  404",
      ].join("\n"),
    );
    for (const line of out.split("\n")) expect(line).toBe(line.trimEnd());
  });

  it("has no trailing newline", () => {
    expect(renderTable(["A"], [["x"]]).endsWith("\n")).toBe(false);
  });

  it("right-aligns columns marked end", () => {
    const out = renderTable(["Name", "Count"], [
      ["home", "7"],
      ["about", "1234"],
    ], { align: ["start", "end"] });
    expect(out.split("\n")).toEqual([
      "Name   Count",
      "home       7",
      "about   1234",
    ]);
  });

  it("aligns wide characters by visible width", () => {
    const out = renderTable(["Title", "N"], [["日本語", "1"], ["abcdef", "2"]]);
    const lines = out.split("\n");
    expect(visibleWidth(lines[1]!.slice(0, lines[1]!.indexOf("1")))).toBe(
      visibleWidth(lines[2]!.slice(0, lines[2]!.indexOf("2"))),
    );
  });

  it("returns just the header when there are no rows", () => {
    expect(renderTable(["Name", "Status"], [])).toBe("Name  Status");
  });

  it("returns an empty string when there are no headers", () => {
    expect(renderTable([], [["x"]])).toBe("");
  });

  it("pads short rows with empty cells", () => {
    expect(renderTable(["A", "B"], [["x"]])).toBe("A  B\nx");
  });

  it("bolds the header only when ansi is given", () => {
    const plain = renderTable(["H"], [["v"]]);
    const styled = renderTable(["H"], [["v"]], { ansi: createAnsi(true) });
    expect(plain).toBe("H\nv");
    expect(styled).toBe("\x1b[1mH\x1b[22m\nv");
    expect(stripAnsi(styled)).toBe(plain);
  });

  it("never exceeds maxWidth and marks cut cells with an ellipsis", () => {
    const longCell = "x".repeat(60);
    const out = renderTable(["Address", "Title"], [
      [longCell, "a much longer title than the rest of the line allows here"],
      ["short", "t"],
    ], { maxWidth: 40 });
    for (const line of out.split("\n")) {
      expect(visibleWidth(line)).toBeLessThanOrEqual(40);
    }
    expect(out).toContain("…");
  });

  it("leaves the table alone when it already fits maxWidth", () => {
    const rows = [["a", "b"]];
    expect(renderTable(["H1", "H2"], rows, { maxWidth: 80 })).toBe(
      renderTable(["H1", "H2"], rows),
    );
  });

  it("shrinks only the widest columns", () => {
    const out = renderTable(["id", "description"], [
      ["1", "y".repeat(50)],
    ], { maxWidth: 30 });
    const [header, row] = out.split("\n") as [string, string];
    expect(header.startsWith("id  ")).toBe(true);
    expect(visibleWidth(row)).toBeLessThanOrEqual(30);
    expect(row.startsWith("1  ")).toBe(true);
  });

  it("neutralises control characters and escape sequences in cells", () => {
    const out = renderTable(["Title"], [
      ["line one\nline two\tTabbed\x1b[2J\x1b]0;pwned\x07end"],
    ]);
    const lines = out.split("\n");
    expect(lines).toHaveLength(2);
    expect(out).not.toMatch(/[\x00-\x08\x0b-\x1f\x7f]/);
    expect(out).toContain("line one line two Tabbed");
  });

  it("neutralises escape sequences in the header", () => {
    const out = renderTable(["\x1b[31mRed\x1b[0m"], []);
    expect(out).not.toContain("\x1b");
  });

  it("applies the same cleaning when maxWidth truncates", () => {
    const out = renderTable(["A"], [["\x1b[31m" + "z".repeat(30) + "\n"]], {
      maxWidth: 10,
    });
    expect(out).not.toContain("\x1b");
    expect(out.split("\n")).toHaveLength(2);
    for (const line of out.split("\n")) expect(visibleWidth(line)).toBeLessThanOrEqual(10);
  });
});

describe("renderKeyValues", () => {
  it("pads keys to the widest key", () => {
    expect(renderKeyValues([
      ["Status", "done"],
      ["URLs", "42"],
    ])).toBe("Status  done\nURLs    42");
  });

  it("returns an empty string for no pairs", () => {
    expect(renderKeyValues([])).toBe("");
  });

  it("dims keys only when ansi is given", () => {
    const styled = renderKeyValues([["Key", "v"]], createAnsi(true));
    expect(styled).toBe("\x1b[2mKey\x1b[22m  v");
    expect(stripAnsi(styled)).toBe("Key  v");
  });

  it("cleans control characters from values", () => {
    const out = renderKeyValues([["Start", "https://x\n\x1b[2Jevil"]]);
    expect(out).not.toContain("\x1b");
    expect(out.split("\n")).toHaveLength(1);
  });

  it("keeps a pair with an empty value on one line", () => {
    expect(renderKeyValues([["Long key", ""], ["K", "v"]])).toBe("Long key\nK         v");
  });
});

describe("renderTable style", () => {
  const a = createAnsi(true);

  it("colours after padding: widths come from the plain text and stripping gives the plain table", () => {
    const rows = [["a", "ok"], ["longer", "bad"]];
    const plain = renderTable(["Name", "State"], rows, { align: ["start", "end"] });
    const styled = renderTable(["Name", "State"], rows, {
      align: ["start", "end"], style: (r, c, t) => (c === 1 ? (r === 0 ? a.green(t) : a.red(t)) : t),
    });
    expect(stripAnsi(styled)).toBe(plain);
    expect(styled).toContain("\x1b[32mok\x1b[39m");
    expect(styled).toContain("\x1b[31mbad\x1b[39m");
  });

  it("styles the fitted text of a cut cell and never calls style for the header or an empty cell", () => {
    const seen: string[] = [];
    const out = renderTable(["H", "I"], [["abcdefghij", ""]], { maxWidth: 8, style: (_r, _c, t) => { seen.push(t); return a.dim(t); } });
    expect(seen).toEqual(["abcd…"]);
    expect(stripAnsi(out).split("\n")[1]).toBe("abcd…");
  });

  it("text that carries its own escape is cleaned before style runs", () => {
    const out = renderTable(["H"], [["x\u001b[31my"]], { style: (_r, _c, t) => a.dim(t) });
    expect(out.replace(/\x1b\[(?:2|22)m/g, "")).not.toContain("\x1b");
  });

  it("renderKeyValues styles the value after cleaning", () => {
    const out = renderKeyValues([["Errors", "3"], ["Name", "n\u001b[1mx"]], a, (row, t) => (row === 0 ? a.red(t) : t));
    expect(out).toContain("\x1b[31m3\x1b[39m");
    expect(stripAnsi(out)).toBe(renderKeyValues([["Errors", "3"], ["Name", "n\u001b[1mx"]]));
  });
});
