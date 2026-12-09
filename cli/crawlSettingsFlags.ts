// The effective crawl settings: config flags over settings.json over the defaults, clamped by the app's own heal.
// `config` prints this; `crawl` passes `config` to the worker. Pure, tested.
import { CRAWL_SETTING_KEYS, healCrawlSettingsPatch, toCrawlConfig, type CrawlSettings } from "../shared/crawl/crawlSettings";
import type { CrawlConfig } from "../shared/crawl/types";
import { CONFIG_FLAGS } from "./commandTable";
import type { CrawlSettingsRead } from "./settingsFile";

export type SettingSource = "flag" | "file" | "default";

export interface EffectiveSettings {
  settings: CrawlSettings;
  /** What the worker's StartMessage takes (toCrawlConfig). */
  config: CrawlConfig;
  sources: Record<keyof CrawlSettings, SettingSource>;
}

/** The CLI flag of each CrawlSettings key, from CONFIG_FLAGS (every key has one: tests/cli/commandTable.test.ts). */
export const FLAG_OF_SETTING = Object.fromEntries(CONFIG_FLAGS.map((f) => [f.setting, f.name])) as Record<keyof CrawlSettings, string>;

/** The raw settings patch the config flags on the command line ask for (unhealed: numbers may be out of range). */
export function settingsPatchFromFlags(flags: Readonly<Record<string, unknown>>, given: ReadonlySet<string>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const f of CONFIG_FLAGS) {
    if (!given.has(f.name)) continue;
    const v = flags[f.name];
    if (f.type === "boolean") {
      if (v === true) patch[f.setting] = f.settingValue;
    } else if (v !== undefined) {
      patch[f.setting] = v;
    }
  }
  return patch;
}

/** Flags over the file over the defaults. A flag value the heal drops (an empty user agent) leaves the lower layer in force. */
export function effectiveCrawlSettings(
  read: CrawlSettingsRead, flags: Readonly<Record<string, unknown>>, given: ReadonlySet<string>,
): EffectiveSettings {
  const fromFlags = healCrawlSettingsPatch(settingsPatchFromFlags(flags, given));
  const settings: CrawlSettings = { ...read.settings, ...fromFlags };
  const sources = Object.fromEntries(CRAWL_SETTING_KEYS.map((k) => [
    k, k in fromFlags ? "flag" : read.fromFile.has(k) ? "file" : "default",
  ])) as Record<keyof CrawlSettings, SettingSource>;
  return { settings, config: toCrawlConfig(settings), sources };
}
