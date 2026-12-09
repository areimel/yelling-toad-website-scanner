import { parseVariantKey, variantKey, type ResolvedMode } from "../../shared/theme";
import type { ModeSetting, Settings } from "../../shared/settings";

/** The dark-mode switch: on is dark, off is light. */
export const modeFromSwitch = (dark: boolean): "light" | "dark" => (dark ? "dark" : "light");

/** Following the system sets "system"; turning it off keeps whichever mode is showing now, so nothing jumps. */
export function modeFromSystemToggle(on: boolean, systemDark: boolean): ModeSetting {
  return on ? "system" : systemDark ? "dark" : "light";
}

/** The settings a theme-and-contrast choice changes: the pair of the given mode. An invalid key changes nothing. */
export function patchForVariant(mode: ResolvedMode, key: string): Partial<Settings> {
  const v = parseVariantKey(key);
  if (!v) return {};
  return mode === "dark" ? { darkTheme: v.theme, darkContrast: v.contrast } : { lightTheme: v.theme, lightContrast: v.contrast };
}

/** The variant key a mode's dropdown shows as selected. */
export function selectedVariant(s: Pick<Settings, "lightTheme" | "darkTheme" | "lightContrast" | "darkContrast">, mode: ResolvedMode): string {
  return mode === "dark" ? variantKey(s.darkTheme, s.darkContrast) : variantKey(s.lightTheme, s.lightContrast);
}
