import { describe, expect, it } from "vitest";
import { defaultCrawlSettings } from "../../shared/crawl/crawlSettings";
import { SETTINGS_VERSION, classifySettingsFile, defaultSettings, healSettings, healSettingsPatch } from "../../shared/settings";

describe("defaultSettings", () => {
  it("matches the contract defaults", () => {
    expect(defaultSettings()).toEqual({
      lightTheme: "toad", darkTheme: "toad", mode: "system", lightContrast: "hard", darkContrast: "hard",
      accent: null, closeToTray: false, notifications: true, checkForUpdates: true, showPerfMonitor: true,
      ...defaultCrawlSettings(),
    });
  });
});

describe("healSettings", () => {
  it("garbage gives defaults", () => {
    for (const raw of [undefined, null, 4, "x", [], {}]) expect(healSettings(raw)).toEqual(defaultSettings());
  });
  it("reads the stored envelope", () => {
    const raw = {
      version: SETTINGS_VERSION,
      values: { lightTheme: "kraft", darkTheme: "graphite", lightContrast: "soft", mode: "dark", accent: "#AABBCC", closeToTray: true, notifications: false },
    };
    expect(healSettings(raw)).toEqual({
      lightTheme: "kraft", darkTheme: "graphite", lightContrast: "soft", darkContrast: "hard",
      mode: "dark", accent: "#aabbcc", closeToTray: true, notifications: false, checkForUpdates: true, showPerfMonitor: true,
      ...defaultCrawlSettings(),
    });
  });
  it("heals each key on its own and fills the rest", () => {
    expect(healSettings({ version: 1, values: { theme: "nope", lightContrast: "medium", mode: "dark", accent: "red", notifications: "no" } }))
      .toEqual({ ...defaultSettings(), mode: "dark" });
  });
  it("a wrong-version envelope gives defaults, a bad version too", () => {
    const values = { theme: "kraft" };
    expect(healSettings({ version: SETTINGS_VERSION + 1, values })).toEqual(defaultSettings());
    expect(healSettings({ version: "1", values })).toEqual(defaultSettings());
    expect(healSettings({ values })).toEqual(defaultSettings());
  });
  it("also accepts bare values (an import bundle)", () => {
    expect(healSettings({ lightTheme: "graphite" }).lightTheme).toBe("graphite");
  });
  it("a legacy single theme fills both per-mode themes", () => {
    const s = healSettings({ version: 1, values: { theme: "kraft" } });
    expect([s.lightTheme, s.darkTheme]).toEqual(["kraft", "kraft"]);
  });
  it("a per-mode theme wins over the legacy one, and the legacy one fills the other mode", () => {
    const s = healSettings({ theme: "kraft", darkTheme: "graphite" });
    expect([s.lightTheme, s.darkTheme]).toEqual(["kraft", "graphite"]);
    expect(healSettings({ theme: "kraft", lightTheme: "nope" }).lightTheme).toBe("kraft");
  });
  it("contrast keys default to hard and heal to a known value", () => {
    expect([defaultSettings().lightContrast, defaultSettings().darkContrast]).toEqual(["hard", "hard"]);
    expect(healSettings({ darkContrast: "soft", lightContrast: "x" })).toMatchObject({ darkContrast: "soft", lightContrast: "hard" });
  });
});

describe("crawl settings", () => {
  it("heal and clamp the crawl keys alongside the app keys", () => {
    const s = healSettings({ version: 1, values: { crawlConcurrency: 99, crawlDelayMs: "x", crawlRespectRobots: false, mode: "dark" } });
    expect(s).toMatchObject({ crawlConcurrency: 20, crawlDelayMs: 0, crawlRespectRobots: false, mode: "dark" });
    expect(healSettingsPatch({ crawlTimeoutMs: 5, lightTheme: "kraft" })).toEqual({ crawlTimeoutMs: 1000, lightTheme: "kraft" });
  });
});

describe("classifySettingsFile", () => {
  it("tells usable, newer and damaged files apart", () => {
    expect(classifySettingsFile({ version: 1, values: { theme: "kraft" } })).toBe("ok");
    expect(classifySettingsFile({ theme: "kraft" })).toBe("ok");
    expect(classifySettingsFile({ version: SETTINGS_VERSION + 1, values: {} })).toBe("newer");
    for (const raw of [null, 4, "x", [], { version: 1 }, { values: {} }, { version: "1", values: {} }, { version: 1, values: 7 }]) {
      expect(classifySettingsFile(raw), JSON.stringify(raw)).toBe("damaged");
    }
  });
});

describe("healSettingsPatch", () => {
  it("keeps valid keys only", () => {
    expect(healSettingsPatch({ lightTheme: "graphite", darkContrast: "soft", mode: "light", nope: 1, closeToTray: true })).toEqual({
      lightTheme: "graphite", darkContrast: "soft", mode: "light", closeToTray: true,
    });
  });
  it("drops invalid values", () => {
    expect(healSettingsPatch({ theme: "x", lightTheme: "x", darkContrast: "mid", mode: "auto", accent: "#12345", closeToTray: 1, notifications: "true", checkForUpdates: "yes", showPerfMonitor: 0 })).toEqual({});
  });
  it("keeps showPerfMonitor when it is a boolean", () => {
    expect(healSettingsPatch({ showPerfMonitor: false })).toEqual({ showPerfMonitor: false });
    expect(defaultSettings().showPerfMonitor).toBe(true);
  });
  it("accent: valid hex is lower-cased, null clears, anything else is dropped", () => {
    expect(healSettingsPatch({ accent: "#ABCDEF" })).toEqual({ accent: "#abcdef" });
    expect(healSettingsPatch({ accent: null })).toEqual({ accent: null });
    expect(healSettingsPatch({ accent: "#abc" })).toEqual({});
    expect(healSettingsPatch({ accent: "javascript:1" })).toEqual({});
  });
  it("non-objects give an empty patch", () => {
    for (const raw of [undefined, null, 1, "x", []]) expect(healSettingsPatch(raw)).toEqual({});
  });
});
