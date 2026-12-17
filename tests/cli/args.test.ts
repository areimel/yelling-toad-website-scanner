import { describe, expect, it } from "vitest";
import { parseCli, resolveCrawlId } from "../../cli/args";
import { CliError } from "../../cli/errors";

/** The CliError parseCli throws for `argv`. */
function usageError(argv: string[]): CliError {
  try {
    parseCli(argv);
  } catch (e) {
    expect(e).toBeInstanceOf(CliError);
    return e as CliError;
  }
  throw new Error(`parseCli(${argv.join(" ")}) did not throw`);
}

describe("parseCli with a leading --", () => {
  it("drops one leading `--` (pnpm passes it on): `-- list --json`, `-- --version`, `-- crawl --help`", () => {
    const list = parseCli(["--", "list", "--json"]);
    expect(list.command.name).toBe("list");
    expect(list.global.json).toBe(true);
    expect(parseCli(["--", "--version"]).global.version).toBe(true);
    expect(parseCli(["--", "crawl", "--help"]).command).toMatchObject({ name: "help", positionals: { command: "crawl" } });
  });
  it("only one: a second `--` is the terminator, so what follows is positional", () => {
    const p = parseCli(["--", "crawl", "--", "--help"]);
    expect(p.command.name).toBe("crawl");
    if (p.command.name === "crawl") expect(p.command.positionals.url).toBe("--help");
  });
});

describe("parseCli", () => {
  it("parses crawl with its flags, applying defaults", () => {
    const p = parseCli(["crawl", "example.com", "--max-urls", "500", "--no-robots", "--mode", "rendered"]);
    expect(p.command.name).toBe("crawl");
    if (p.command.name !== "crawl") return;
    expect(p.command.positionals.url).toBe("example.com");
    expect(p.command.flags["max-urls"]).toBe(500);
    expect(p.command.flags["no-robots"]).toBe(true);
    expect(p.command.flags.subdomains).toBe(false);
    expect(p.command.flags.mode).toBe("rendered");
    expect(p.command.flags.format).toBe("csv");
    expect(p.command.flags.concurrency).toBeUndefined();
    expect([...p.command.given].sort()).toEqual(["max-urls", "mode", "no-robots"]);
  });

  it("takes global flags before or after the command", () => {
    const a = parseCli(["--json", "--data-dir", "/tmp/x", "list"]);
    const b = parseCli(["list", "--data-dir=/tmp/x", "--json"]);
    for (const p of [a, b]) {
      expect(p.command.name).toBe("list");
      expect(p.global.json).toBe(true);
      expect(p.global["data-dir"]).toBe("/tmp/x");
      expect(p.global.quiet).toBe(false);
    }
  });

  it("parses rows with short and long flags and the url command's two positionals", () => {
    const r = parseCli(["rows", "3f9a", "--view", "titles", "--limit", "10", "-q"]);
    expect(r.global.quiet).toBe(true);
    if (r.command.name !== "rows") throw new Error("rows");
    expect(r.command.flags).toMatchObject({ view: "titles", filter: "all", limit: 10, offset: 0 });
    const u = parseCli(["url", "latest", "/about", "--links", "inlinks"]);
    if (u.command.name !== "url") throw new Error("url");
    expect(u.command.positionals).toEqual({ id: "latest", address: "/about" });
    const e = parseCli(["export", "latest", "-o", "out.csv"]);
    if (e.command.name !== "export") throw new Error("export");
    expect(e.command.flags.output).toBe("out.csv");
  });

  it("a bare call, --help and <command> --help are help", () => {
    expect(parseCli([]).command).toMatchObject({ name: "help", positionals: {} });
    expect(parseCli(["--help"]).command).toMatchObject({ name: "help" });
    expect(parseCli(["crawl", "--help"]).command).toMatchObject({ name: "help", positionals: { command: "crawl" } });
    expect(parseCli(["help", "rows"]).command).toMatchObject({ name: "help", positionals: { command: "rows" } });
    expect(parseCli(["--version"]).global.version).toBe(true);
  });

  it("refuses bad input with USAGE and a hint naming the command's help", () => {
    const cases: [string[], RegExp][] = [
      [["frobnicate"], /Unknown command 'frobnicate'/],
      [["crawl", "x.com", "--bogus"], /Unknown flag --bogus for crawl/],
      [["crawl"], /crawl needs <url>/],
      [["crawl", "x.com", "--mode", "fast"], /--mode must be one of raw, rendered/],
      [["crawl", "x.com", "--concurrency", "abc"], /--concurrency needs a whole number/],
      [["crawl", "x.com", "--delay", "1.5"], /--delay needs a whole number/],
      [["rows", "abcd", "--limit", "0"], /--limit must be between 1 and 500/],
      [["rows", "abcd", "--view", "nope"], /--view must be one of/],
      [["list", "extra"], /Unexpected argument 'extra'/],
      [["list", "--json", "--no-json"], /cannot be used together/],
      [["resume", "abcd", "--concurrency", "3"], /resume does not take --concurrency/],
      [["crawl", "x.com", "--mode"], /needs a value/],
    ];
    for (const [argv, message] of cases) {
      const e = usageError(argv);
      expect(e.code, argv.join(" ")).toBe("USAGE");
      expect(e.exitCode).toBe(2);
      expect(e.message, argv.join(" ")).toMatch(message);
      expect(e.hint).toMatch(/yelling-toad help/);
    }
    expect(usageError(["crawl", "x", "--bogus"]).hint).toContain("yelling-toad help crawl");
  });

  it("accepts a negative number written as --flag=-n (config flags are clamped later)", () => {
    const p = parseCli(["config", "--delay=-5"]);
    if (p.command.name !== "config") throw new Error("config");
    expect(p.command.flags.delay).toBe(-5);
    expect(usageError(["config", "--delay", "-5"]).message).toMatch(/write --delay=<value>/);
  });
});

describe("resolveCrawlId", () => {
  const recs = [
    { id: "3f9a1c20b7e4d511", startedAt: 100 },
    { id: "3f9b000000000000", startedAt: 300 },
    { id: "a1b2c3d4e5f60718", startedAt: 200 },
  ];
  const code = (input: string): string => {
    try { resolveCrawlId(recs, input); } catch (e) { return (e as CliError).code; }
    return "ok";
  };

  it("finds a full id, a unique prefix (any case) and latest", () => {
    expect(resolveCrawlId(recs, "3f9a1c20b7e4d511").id).toBe("3f9a1c20b7e4d511");
    expect(resolveCrawlId(recs, "3F9A").id).toBe("3f9a1c20b7e4d511");
    expect(resolveCrawlId(recs, "a1b2").id).toBe("a1b2c3d4e5f60718");
    expect(resolveCrawlId(recs, "latest").id).toBe("3f9b000000000000");
  });

  it("reports ambiguous, unknown, too short and empty", () => {
    expect(code("3f9")).toBe("NOT_FOUND");            // under 4 characters
    expect(code("3f9a1")).toBe("ok");
    expect(code("3f9b0")).toBe("ok");
    expect(resolveCrawlId(recs, "3f9b").id).toBe("3f9b000000000000");
    expect(code("ffff")).toBe("NOT_FOUND");
    expect(code("not-an-id")).toBe("NOT_FOUND");
    expect(code("latest")).toBe("ok");
    expect(() => resolveCrawlId([], "latest")).toThrow(/no saved crawls/);
    const two = [...recs, { id: "3f9a1c20b7e4ffff", startedAt: 1 }];
    try { resolveCrawlId(two, "3f9a"); throw new Error("no throw"); } catch (e) {
      expect((e as CliError).code).toBe("AMBIGUOUS_ID");
      expect((e as CliError).exitCode).toBe(3);
    }
  });
});

describe("output flags", () => {
  it("crawl and outputs map them; resume refuses them", () => {
    const c = parseCli(["crawl", "example.com", "--sitemap", "--sitemap-formats", "xml,json", "--sitemap-all", "--report-md", "--report-pdf"]);
    expect(c.command.name).toBe("crawl");
    if (c.command.name === "crawl") expect(c.command.flags).toMatchObject({ sitemap: true, "sitemap-formats": "xml,json", "sitemap-all": true, "report-md": true, "report-pdf": true });
    const o = parseCli(["outputs", "latest", "--make", "--sitemap"]);
    expect(o.command.name).toBe("outputs");
    if (o.command.name === "outputs") expect(o.command.flags).toMatchObject({ make: true, sitemap: true, "report-md": false });
    expect(usageError(["resume", "latest", "--sitemap"]).message).toContain("resume does not take --sitemap");
    expect(usageError(["outputs", "latest", "--max-urls", "5"]).code).toBe("USAGE");
  });
});
