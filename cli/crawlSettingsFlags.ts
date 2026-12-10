// The effective crawl settings: config flags over settings.json over the defaults, clamped by the app's own heal.
// `config` prints this; `crawl` passes `config` to the worker. Pure, tested.
import { CRAWL_LIMITS, CRAWL_SETTING_KEYS, CRAWL_USER_AGENT_MAX, healCrawlSettingsPatch, toCrawlConfig, type CrawlSettings } from "../shared/crawl/crawlSettings";
import { droppedExtensions } from "../shared/crawl/fetchTypes";
import type { CrawlConfig } from "../shared/crawl/types";
import { plural } from "./output/plural";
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

/** The allowed inclusive range of a number flag (CRAWL_LIMITS, the table the clamp uses); null for any other flag. */
export function limitsOfFlag(f: { setting?: keyof CrawlSettings | undefined }): { min: number; max: number } | null {
  return f.setting !== undefined && Object.hasOwn(CRAWL_LIMITS, f.setting) ? CRAWL_LIMITS[f.setting as keyof typeof CRAWL_LIMITS] : null;
}

/**
 * One line per config flag whose value the heal changes: a number outside CRAWL_LIMITS (clamped), a user agent longer than
 * the limit (cut). The clamp itself is healCrawlSettingsPatch; this only says it happened.
 */
export function clampWarnings(flags: Readonly<Record<string, unknown>>, given: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const f of CONFIG_FLAGS) {
    if (!given.has(f.name)) continue;
    const v = flags[f.name];
    const limits = limitsOfFlag(f);
    if (limits !== null && typeof v === "number") {
      if (v < limits.min) out.push(`--${f.name} ${v} is below the limit; using ${limits.min}`);
      else if (v > limits.max) out.push(`--${f.name} ${v} is above the limit; using ${limits.max}`);
    } else if (f.name === "user-agent" && typeof v === "string" && v.trim().length > CRAWL_USER_AGENT_MAX) {
      out.push(`--user-agent is longer than ${CRAWL_USER_AGENT_MAX} characters; using the first ${CRAWL_USER_AGENT_MAX}`);
    } else if (f.name === "extensions" && typeof v === "string") {
      const n = droppedExtensions(v);
      if (n > 0) out.push(`--extensions: ${plural(n, "entry", "entries")} ${n === 1 ? "was" : "were"} not valid ${n === 1 ? "an extension" : "extensions"} and ${n === 1 ? "was" : "were"} dropped`);
    }
  }
  return out;
}
