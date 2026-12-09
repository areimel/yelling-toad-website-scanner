// Colour on: the tables paint cells themselves, so the text stays plain until colour is added (no mangled escapes,
// widths from the plain text), and a crawled string still cannot carry its own escape sequence.
import { describe, expect, it } from "vitest";
import { stripAnsi } from "../../cli/output/ansi";
import { run } from "../../cli/run";
import { testIo } from "./cliIo";
import { makeDataDir } from "./crawlFixture";

// The SGR codes cli/output/ansi.ts emits: bold, dim, red, yellow, green, cyan and their closers.
const KNOWN_SGR = /\x1b\[(?:1|2|22|31|32|33|36|39)m/g;
const EVIL = "evil\u001b[31;1mred\u001b]0;pwned\u0007";

async function out(dir: string, argv: string[], color: boolean): Promise<string> {
  const t = testIo({ tty: true, env: color ? {} : { NO_COLOR: "1" } });
  expect(await run([...argv, "--data-dir", dir], t.io)).toBe(0);
  return t.stdout.text;
}

const d = makeDataDir({
  crawls: [
    { name: EVIL },
    { name: "gone", status: "paused", finishedAt: null, file: false },
    { name: "stale", status: "running", finishedAt: null },
  ],
});

const CASES: [string, string[]][] = [
  ["list", ["list"]],
  ["show", ["show", "latest"]],
  ["show of the evil name", ["show", "0001000000000000"]],
  ["config", ["config"]],
];

describe.each(CASES)("%s with colour on", (_name, argv) => {
  it("is the colour-off output once the colour codes are stripped, and has real SGR codes", async () => {
    const plain = await out(d.dataDir, argv, false);
    const colour = await out(d.dataDir, argv, true);
    expect(stripAnsi(colour)).toBe(plain);
    expect(colour).toMatch(/\x1b\[\d+m/);
    expect(plain).not.toContain("\x1b");
  });

  it("carries no escape sequence but the CLI's own", async () => {
    const colour = await out(d.dataDir, argv, true);
    expect(colour.replace(KNOWN_SGR, "")).not.toContain("\x1b");
  });
});

describe("tables with colour on", () => {
  it("show paints the error count red", async () => {
    expect(await out(d.dataDir, ["show", "0001000000000000"], true)).toMatch(/\x1b\[31m\d+\x1b\[39m/);
  });

  it("list colours the status cell by tone", async () => {
    const colour = await out(d.dataDir, ["list"], true);
    expect(colour).toContain("\x1b[32mDone");
  });
});
