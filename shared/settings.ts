import { brand } from "./brand";
import { isObject } from "./collections/heal";
import { defaultCrawlSettings, healCrawlSettingsPatch, type CrawlSettings } from "./crawl/crawlSettings";
import { WINDOW_BG, isContrast, isThemeId, resolveVariant, type Contrast, type ThemeId } from "./theme";

export type ModeSetting = "system" | "light" | "dark";
export interface Settings extends CrawlSettings {
  lightTheme: ThemeId;       // from shared/theme.ts; used while the mode in force is light
  darkTheme: ThemeId;        // used while the mode in force is dark
  mode: ModeSetting;
  lightContrast: Contrast;   // "soft" or "hard", used while the mode in force is light
  darkContrast: Contrast;
  accent: string | null;     // ^#[0-9a-f]{6}$ override of --accent, null = theme accent
  closeToTray: boolean;      // default false
  notifications: boolean;    // default true
  checkForUpdates: boolean;  // default true: one request to GitHub at startup (packaged builds)
  showPerfMonitor: boolean;  // default true: CPU and RAM in the footer, polled through app:perf-metrics
}
// file settings.json = { version, values }. Adding a key with a default needs no bump: an older file simply
// lacks it and heals to the default. Bump only when a stored key changes meaning, with a migration here.
export const SETTINGS_VERSION = 1;

const MODES: readonly ModeSetting[] = ["system", "light", "dark"];
const HEX = /^#[0-9a-fA-F]{6}$/;

export function defaultSettings(): Settings {     // theme/mode from brand
  const theme: ThemeId = isThemeId(brand.defaultTheme) ? brand.defaultTheme : "blueprint";
  return {
    lightTheme: theme, darkTheme: theme,
    mode: brand.defaultMode,
    lightContrast: "hard", darkContrast: "hard",
    accent: null, closeToTray: false, notifications: true, checkForUpdates: true, showPerfMonitor: true,
    ...defaultCrawlSettings(),
  };
}

/** Keeps only the keys whose value is valid, so a patch and a stored file share one rule set. */
export function healSettingsPatch(raw: unknown): Partial<Settings> {
  const out: Partial<Settings> = {};
  if (!isObject(raw)) return out;
  // A legacy single `theme` fills whichever per-mode key the input does not itself carry validly.
  if (isThemeId(raw.lightTheme)) out.lightTheme = raw.lightTheme;
  else if (isThemeId(raw.theme)) out.lightTheme = raw.theme;
  if (isThemeId(raw.darkTheme)) out.darkTheme = raw.darkTheme;
  else if (isThemeId(raw.theme)) out.darkTheme = raw.theme;
  if (MODES.includes(raw.mode as ModeSetting)) out.mode = raw.mode as ModeSetting;
  if (isContrast(raw.lightContrast)) out.lightContrast = raw.lightContrast;
  if (isContrast(raw.darkContrast)) out.darkContrast = raw.darkContrast;
  if (raw.accent === null) out.accent = null;
  else if (typeof raw.accent === "string" && HEX.test(raw.accent)) out.accent = raw.accent.toLowerCase();
  if (typeof raw.closeToTray === "boolean") out.closeToTray = raw.closeToTray;
  if (typeof raw.notifications === "boolean") out.notifications = raw.notifications;
  if (typeof raw.checkForUpdates === "boolean") out.checkForUpdates = raw.checkForUpdates;
  if (typeof raw.showPerfMonitor === "boolean") out.showPerfMonitor = raw.showPerfMonitor;
  return { ...out, ...healCrawlSettingsPatch(raw) };
}

/**
 * What a parsed settings.json is: usable (`ok`, including a bare values object), written by a newer
 * version (`newer`: read defaults, never overwrite), or not settings at all (`damaged`).
 */
export function classifySettingsFile(raw: unknown): "ok" | "newer" | "damaged" {
  if (!isObject(raw)) return "damaged";
  if (!isObject(raw.values)) return "values" in raw || "version" in raw ? "damaged" : "ok";
  if (typeof raw.version !== "number") return "damaged";
  return raw.version > SETTINGS_VERSION ? "newer" : "ok";
}

/**
 * Accepts the stored envelope `{ version, values }` or a bare values object. A file written by a newer
 * version (higher `version`) is not understood and gives the defaults; missing or bad keys get defaults.
 */
export function healSettings(raw: unknown): Settings {
  let values: unknown = raw;
  if (isObject(raw) && isObject(raw.values)) {
    if (typeof raw.version !== "number" || raw.version > SETTINGS_VERSION) return defaultSettings();
    values = raw.values;
  }
  return { ...defaultSettings(), ...healSettingsPatch(values) };
}

/** The window background (`--bg`) for these settings; main paints it before the page does. */
export function windowBackground(s: Settings, systemDark: boolean): string {
  const v = resolveVariant(s, systemDark);
  return WINDOW_BG[v.theme][v.mode][v.contrast];
}
