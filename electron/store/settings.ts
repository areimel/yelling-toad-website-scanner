import { nativeTheme, type BrowserWindow } from "electron";
import { SETTINGS_VERSION, classifySettingsFile, defaultSettings, healSettings, healSettingsPatch, windowBackground, type Settings } from "../../shared/settings";
import { log } from "../features/logger";
import { getBackend } from "./backend";

const listeners = new Set<(s: Settings) => void>();
let current: Settings | null = null;
let newer = false;      // the file was written by a newer version: use defaults and never overwrite it
let damaged = false;    // the file exists but is not settings: moved aside before the first write

export function getSettings(): Settings {
  if (current) return current;
  const store = getBackend();
  if (store.isNewer("settings")) {
    newer = true;
    log.warn("settings", "The settings were saved by a newer version; using defaults and leaving them alone");
    return (current = defaultSettings());
  }
  let raw: unknown;
  try { raw = store.settings.read(); } catch { damaged = true; return (current = defaultSettings()); }
  if (raw === undefined) return (current = defaultSettings());
  const kind = classifySettingsFile(raw);
  newer = kind === "newer";
  damaged = kind === "damaged";
  if (newer) log.warn("settings", "The settings were saved by a newer version; using defaults and leaving them alone");
  return (current = kind === "ok" ? healSettings(raw) : defaultSettings());
}

/** Persists unless the settings belong to a newer version; damaged ones are moved aside first, never overwritten. */
function persist(next: Settings): void {
  if (newer) return;
  const store = getBackend();
  if (damaged) {
    try { store.settings.quarantine(); damaged = false; } catch (e) {
      log.error("settings", "Could not move the unreadable settings aside; not saving", e);
      return;
    }
  }
  try {
    store.settings.write({ version: SETTINGS_VERSION, values: next as unknown as Record<string, unknown> });
  } catch (e) { log.error("settings", "Could not save the settings", e); }
}

/**
 * nativeTheme follows the mode (menus, dialogs, prefers-color-scheme); the window background follows the theme.
 * Only the main window is repainted (hidden crawl-render windows keep their own colour). window.ts imports this
 * module, so the window is passed in rather than imported; window.ts also repaints itself on every change.
 */
export function applySettingsToNative(s: Settings = getSettings(), main?: BrowserWindow | null): void {
  nativeTheme.themeSource = s.mode;
  if (main && !main.isDestroyed()) main.setBackgroundColor(windowBackground(s, nativeTheme.shouldUseDarkColors));
}

function notify(s: Settings): void {
  for (const cb of [...listeners]) {
    try { cb(s); } catch { /* one bad listener must not stop the others */ }
  }
}

/** `patch` is untrusted: unknown and invalid keys are dropped. */
export function updateSettings(patch: unknown): Settings {
  const prev = getSettings();
  const next = { ...prev, ...healSettingsPatch(patch) };
  if ((Object.keys(next) as (keyof Settings)[]).every((k) => next[k] === prev[k])) return prev;
  current = next;
  persist(next);
  applySettingsToNative(next);
  notify(next);
  return next;
}

/** Data reset: back to defaults and the stored settings removed (newer data is moved aside by resetData first). */
export function resetSettings(): Settings {
  try { getBackend().settings.clear(); } catch (e) { log.error("settings", "Could not clear the settings", e); }
  newer = damaged = false;
  current = defaultSettings();
  applySettingsToNative(current);
  notify(current);
  return current;
}

export function onSettingsChanged(cb: (s: Settings) => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
