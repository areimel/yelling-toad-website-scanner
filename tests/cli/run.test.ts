import { describe, expect, it } from "vitest";
import { run } from "../../cli/run";
import { COMMAND_NAMES } from "../../cli/commandTable";
import { ERROR_CODE_IDS } from "../../cli/errors";
import { VIEW_IDS } from "../../shared/crawl/views";
import { tempDir, testIo } from "./cliIo";

const pkgVersion = (): string => (JSON.parse(require("node:fs").readFileSync(require("node:path").resolve(__dirname, "../../package.json"), "utf8")) as { version: string }).version;

describe("run", () => {
  it("--version prints package.json's version", async () => {
    const { io, stdout } = testIo();
    expect(await run(["--version"], io)).toBe(0);
    expect(stdout.text).toBe(`${pkgVersion()}\n`);
  });

  it("an explicit --json prints --version as JSON; JSON only because of a pipe keeps the bare version", async () => {
    const t = testIo();
    expect(await run(["--version", "--json"], t.io)).toBe(0);
    expect(JSON.parse(t.stdout.text)).toEqual({ version: pkgVersion() });
    const piped = testIo();
    await run(["--version"], piped.io);
    expect(piped.stdout.text).toBe(`${pkgVersion()}\n`);
  });

  it("an explicit --json prints help as the schema's command structure; piped alone it stays text", async () => {
    const all = testIo();
    expect(await run(["help", "--json"], all.io)).toBe(0);
    const doc = JSON.parse(all.stdout.text);
    expect(doc.commands.map((c: { name: string }) => c.name)).toEqual(COMMAND_NAMES);
    expect(doc.globalFlags.length).toBeGreaterThan(0);
    const schema = testIo();
    await run(["schema"], schema.io);
    expect(doc.commands).toEqual(JSON.parse(schema.stdout.text).commands);
    const one = testIo();
    expect(await run(["help", "crawl", "--json"], one.io)).toBe(0);
    const oneDoc = JSON.parse(one.stdout.text);
    expect(oneDoc.commands).toHaveLength(1);
    expect(oneDoc.commands[0]).toEqual(doc.commands.find((c: { name: string }) => c.name === "crawl"));
    const viaFlag = testIo();
    await run(["crawl", "--help", "--json"], viaFlag.io);
    expect(JSON.parse(viaFlag.stdout.text).commands[0].name).toBe("crawl");
    const piped = testIo();
    await run(["help"], piped.io);
    expect(piped.stdout.text).toContain("Usage:");
  });

  it("help lists every command, as text even when piped; help <command> shows its flags", async () => {
    const t = testIo();
    expect(await run(["help"], t.io)).toBe(0);
    for (const name of COMMAND_NAMES) expect(t.stdout.text).toContain(`  ${name}`);
    const c = testIo();
    expect(await run(["crawl", "--help"], c.io)).toBe(0);
    expect(c.stdout.text).toContain("--max-urls <n>");
    expect(c.stdout.text).toContain("--fail-on <error|warning|notice>");
    const bare = testIo();
    expect(await run([], bare.io)).toBe(0);
    expect(bare.stdout.text).toBe(t.stdout.text);
  });

  it("schema is one JSON document with commands, views, issues, statuses and codes", async () => {
    const { io, stdout, stderr } = testIo();
    expect(await run(["schema"], io)).toBe(0);
    expect(stderr.text).toBe("");
    const doc = JSON.parse(stdout.text);
    expect(doc.commands.map((c: { name: string }) => c.name)).toEqual(COMMAND_NAMES);
    expect(doc.views.map((v: { id: string }) => v.id)).toEqual([...VIEW_IDS]);
    const internal = doc.views[0];
    expect(internal.columns[0]).toMatchObject({ id: "address", label: "Address", type: "url" });
    expect(internal.filters[0]).toEqual({ id: "all", label: "All", kind: "predicate" });
    expect(internal.defaultSort).toEqual({ column: "crawledAt", dir: "asc" });
    expect(doc.issues.length).toBeGreaterThan(10);
    expect(doc.statuses.find((s: { id: string }) => s.id === "paused")).toMatchObject({ resumable: true, final: false });
    expect(doc.errorCodes.map((e: { code: string }) => e.code)).toEqual(ERROR_CODE_IDS);
    expect(doc.exitCodes[0]).toMatchObject({ exit: 0 });
  });

  it("config --concurrency 99 is clamped to 20 and says it came from the flag", async () => {
    const dir = tempDir();
    const { io, stdout } = testIo();
    expect(await run(["config", "--concurrency", "99", "--data-dir", dir], io)).toBe(0);
    const doc = JSON.parse(stdout.text);
    expect(doc.dataDir).toBe(dir);
    expect(doc.settingsFile.source).toBe("defaults");
    expect(doc.config.concurrency).toBe(20);
    expect(doc.settings.find((s: { key: string }) => s.key === "crawlConcurrency")).toEqual({ key: "crawlConcurrency", flag: "--concurrency", value: 20, source: "flag" });
    expect(doc.settings.find((s: { key: string }) => s.key === "crawlDelayMs")).toMatchObject({ source: "default" });
  });

  it("config in a terminal prints a table", async () => {
    const { io, stdout } = testIo({ tty: true, env: { NO_COLOR: "1" } });
    expect(await run(["config", "--data-dir", tempDir()], io)).toBe(0);
    expect(stdout.text).toMatch(/crawlConcurrency\s+5\s+default\s+--concurrency/);
  });

  it("YELLING_TOAD_DATA_DIR picks the data folder", async () => {
    const dir = tempDir();
    const { io, stdout } = testIo({ env: { YELLING_TOAD_DATA_DIR: dir } });
    await run(["config"], io);
    expect(JSON.parse(stdout.text).dataDir).toBe(dir);
  });

  it("a usage error is exit 2 with a JSON error on stderr when piped, text in a terminal", async () => {
    const piped = testIo();
    expect(await run(["crawl", "x.com", "--bogus"], piped.io)).toBe(2);
    expect(piped.stdout.text).toBe("");
    expect(JSON.parse(piped.stderr.text)).toEqual({
      error: { code: "USAGE", message: "Unknown flag --bogus for crawl", hint: "Run `yelling-toad help crawl` for its usage." },
    });
    const tty = testIo({ tty: true, env: { NO_COLOR: "1" } });
    expect(await run(["nope"], tty.io)).toBe(2);
    expect(tty.stderr.text).toMatch(/^error: Unknown command 'nope'\nhint: /);
  });

  it("an error thrown by a command is reported through toCliError", async () => {
    const { io, stderr } = testIo();
    expect(await run(["help", "nope"], io)).toBe(2);
    expect(JSON.parse(stderr.text).error.code).toBe("USAGE");
  });
});
