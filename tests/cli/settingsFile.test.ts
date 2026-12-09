import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { effectiveCrawlSettings } from "../../cli/crawlSettingsFlags";
import { SETTINGS_FILE, readCrawlSettings } from "../../cli/settingsFile";
import { defaultCrawlSettings } from "../../shared/crawl/crawlSettings";
import { run } from "../../cli/run";
import { tempDir, testIo } from "./cliIo";

const withFile = (content: string): string => {
  const dir = tempDir();
  writeFileSync(join(dir, SETTINGS_FILE), content);
  return dir;
};

describe("readCrawlSettings", () => {
  it("no file: the defaults, no warning", () => {
    const r = readCrawlSettings(tempDir());
    expect(r).toMatchObject({ source: "defaults", settings: defaultCrawlSettings() });
    expect(r.warning).toBeUndefined();
    expect(r.fromFile.size).toBe(0);
  });

  it("reads the app's envelope, healed and clamped, and says which keys it had", () => {
    const dir = withFile(JSON.stringify({ version: 1, values: { crawlConcurrency: 50, crawlDelayMs: 250, mode: "dark", crawlSubdomains: "yes" } }));
    const r = readCrawlSettings(dir);
    expect(r.source).toBe("file");
    expect(r.settings.crawlConcurrency).toBe(20);
    expect(r.settings.crawlDelayMs).toBe(250);
    expect(r.settings.crawlSubdomains).toBe(false);
    expect([...r.fromFile].sort()).toEqual(["crawlConcurrency", "crawlDelayMs"]);
    expect(Object.keys(r.settings).sort()).toEqual(Object.keys(defaultCrawlSettings()).sort());
  });

  it("a damaged, unparsable or newer file gives the defaults and a warning", () => {
    for (const content of ["{ nope", JSON.stringify([1, 2]), JSON.stringify({ version: 9, values: { crawlDelayMs: 5 } })]) {
      const r = readCrawlSettings(withFile(content));
      expect(r.source, content).toBe("defaults");
      expect(r.settings).toEqual(defaultCrawlSettings());
      expect(r.warning, content).toMatch(/settings\.json/);
    }
  });
});

describe("effectiveCrawlSettings", () => {
  it("flags over the file over the defaults, clamped, with each value's source", () => {
    const read = readCrawlSettings(withFile(JSON.stringify({ version: 1, values: { crawlDelayMs: 250, crawlMaxDepth: 3 } })));
    const flags = { concurrency: 99, "max-depth": 2, "no-robots": true, subdomains: false, "user-agent": "  " };
    const eff = effectiveCrawlSettings(read, flags, new Set(["concurrency", "max-depth", "no-robots", "user-agent"]));
    expect(eff.settings).toMatchObject({ crawlConcurrency: 20, crawlDelayMs: 250, crawlMaxDepth: 2, crawlRespectRobots: false });
    expect(eff.sources).toMatchObject({
      crawlConcurrency: "flag", crawlDelayMs: "file", crawlMaxDepth: "flag", crawlRespectRobots: "flag",
      crawlUserAgent: "default", crawlSubdomains: "default",
    });
    expect(eff.config).toMatchObject({ concurrency: 20, delayMs: 250, maxDepth: 2, respectRobots: false });
  });
});

describe("config's `Settings:` line", () => {
  const text = async (dir: string): Promise<{ out: string; err: string }> => {
    const t = testIo();
    expect(await run(["config", "--no-json", "--no-color", "--data-dir", dir], t.io)).toBe(0);
    return { out: t.stdout.text, err: t.stderr.text };
  };
  it("a damaged settings.json says it could not be read, not that there is no file", async () => {
    const r = await text(withFile("{ not json"));
    expect(r.err).toContain("settings.json cannot be read");
    expect(r.out).toContain("Settings: defaults (settings.json could not be read)");
    expect(r.out).not.toContain("no settings file");
  });
  it("no file says so", async () => {
    expect((await text(tempDir())).out).toContain("Settings: defaults (no settings file)");
  });
});
