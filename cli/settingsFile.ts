// The app's crawl settings, read from settings.json in the data folder. Read only: the CLI never writes settings.
import { readJsonFileIn } from "../electron/store/jsonStoreCore";
import { CRAWL_SETTING_KEYS, defaultCrawlSettings, healCrawlSettingsPatch, type CrawlSettings } from "../shared/crawl/crawlSettings";
import { classifySettingsFile, healSettings } from "../shared/settings";
import { isObject } from "../shared/collections/heal";

export const SETTINGS_FILE = "settings.json";

export interface CrawlSettingsRead {
  settings: CrawlSettings;
  /** "file" when settings.json was read (keys it lacks still have their defaults); "defaults" otherwise. */
  source: "file" | "defaults";
  /** The keys whose value came from settings.json (valid there), for `config`'s per-key source. */
  fromFile: ReadonlySet<keyof CrawlSettings>;
  /** Set when settings.json exists but was not used (damaged or from a newer version). The file is left alone. */
  warning?: string;
}

/** The crawl settings the app would use with this data folder. A missing, damaged or newer file gives the defaults. */
export function readCrawlSettings(dataDir: string): CrawlSettingsRead {
  const defaults = (warning?: string): CrawlSettingsRead => ({
    settings: defaultCrawlSettings(), source: "defaults", fromFile: new Set(), ...(warning ? { warning } : {}),
  });
  const read = readJsonFileIn(dataDir, SETTINGS_FILE);
  if (read.status === "missing") return defaults();
  if (read.status === "unreadable") return defaults(`${SETTINGS_FILE} cannot be read; using the default crawl settings`);
  const kind = classifySettingsFile(read.value);
  if (kind === "damaged") return defaults(`${SETTINGS_FILE} is not a settings file; using the default crawl settings`);
  if (kind === "newer") return defaults(`${SETTINGS_FILE} was saved by a newer version of the app; using the default crawl settings`);

  const all = healSettings(read.value);
  const settings = Object.fromEntries(CRAWL_SETTING_KEYS.map((k) => [k, all[k]])) as unknown as CrawlSettings;
  const raw = read.value as Record<string, unknown>;
  const values = isObject(raw.values) ? raw.values : raw;
  const fromFile = new Set(Object.keys(healCrawlSettingsPatch(values)) as (keyof CrawlSettings)[]);
  return { settings, source: "file", fromFile };
}
