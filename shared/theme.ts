export const THEMES = [
  { id: "toad", name: "Toad" }, { id: "blueprint", name: "Blueprint" }, { id: "graphite", name: "Graphite" }, { id: "kraft", name: "Kraft" },
  { id: "gruvbox", name: "Gruvbox" }, { id: "kojima", name: "Kojima" },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];
export type ResolvedMode = "light" | "dark";
export const MODES = ["light", "dark"] as const;

/** Soft is a lower-contrast variant of a mode, hard the high-contrast one. Chosen per mode in the settings. */
export const CONTRASTS = [{ id: "soft", name: "Soft" }, { id: "hard", name: "Hard" }] as const;
export type Contrast = (typeof CONTRASTS)[number]["id"];
export const isContrast = (x: unknown): x is Contrast => CONTRASTS.some((c) => c.id === x);

/** --bg per theme, mode and contrast, for BrowserWindow backgroundColor. tests/theme.test.ts checks it against the CSS. */
export const WINDOW_BG: Record<ThemeId, Record<ResolvedMode, Record<Contrast, string>>> = {
  toad: {
    light: { soft: "#DDE2C9", hard: "#E5EAD2" },
    dark: { soft: "#292B1F", hard: "#22241A" },
  },
  blueprint: {
    light: { soft: "#E6EBF1", hard: "#EEF2F6" },
    dark: { soft: "#16294A", hard: "#0F2A52" },
  },
  graphite: {
    light: { soft: "#E8E9EC", hard: "#F1F2F4" },
    dark: { soft: "#272B30", hard: "#23272C" },
  },
  kraft: {
    light: { soft: "#E6DCCA", hard: "#EFE6D6" },
    dark: { soft: "#2E261E", hard: "#2B2219" },
  },
  gruvbox: {
    light: { soft: "#F2E5BC", hard: "#F9F5D7" },
    dark: { soft: "#282828", hard: "#1D2021" },
  },
  kojima: {
    light: { soft: "#E7E2D5", hard: "#F6F3EA" },
    dark: { soft: "#1D1C18", hard: "#0E0D0B" },
  },
};
export const isThemeId = (x: unknown): x is ThemeId => THEMES.some((t) => t.id === x);

/** "system" follows the OS preference; anything else is taken as is. */
export function resolveMode(mode: "system" | "light" | "dark", systemDark: boolean): ResolvedMode {
  return mode === "system" ? (systemDark ? "dark" : "light") : mode;
}

/** The mode in force, with the theme and contrast chosen for that mode. */
export function resolveVariant(
  s: { mode: "system" | "light" | "dark"; lightTheme: ThemeId; darkTheme: ThemeId; lightContrast: Contrast; darkContrast: Contrast },
  systemDark: boolean,
): { theme: ThemeId; mode: ResolvedMode; contrast: Contrast } {
  const mode = resolveMode(s.mode, systemDark);
  return mode === "dark"
    ? { theme: s.darkTheme, mode, contrast: s.darkContrast }
    : { theme: s.lightTheme, mode, contrast: s.lightContrast };
}

/** A theme and contrast as one string ("kraft:soft"), the value of a style dropdown. */
export const variantKey = (theme: ThemeId, contrast: Contrast): string => `${theme}:${contrast}`;

export function parseVariantKey(key: unknown): { theme: ThemeId; contrast: Contrast } | null {
  if (typeof key !== "string") return null;
  const [theme, contrast, ...rest] = key.split(":");
  return rest.length === 0 && isThemeId(theme) && isContrast(contrast) ? { theme, contrast } : null;
}

/** Every theme x contrast as dropdown options, e.g. "Kraft, soft" (sentence case). */
export function variantOptions(): { value: string; label: string }[] {
  return THEMES.flatMap((t) => CONTRASTS.map((c) => ({ value: variantKey(t.id, c.id), label: `${t.name}, ${c.name.toLowerCase()}` })));
}

/** Every theme x mode x contrast, for tests, the checker and the settings. */
export function themeVariants(): { theme: ThemeId; themeName: string; mode: ResolvedMode; contrast: Contrast; label: string }[] {
  const out: ReturnType<typeof themeVariants> = [];
  for (const t of THEMES) for (const mode of MODES) for (const c of CONTRASTS) {
    out.push({ theme: t.id, themeName: t.name, mode, contrast: c.id, label: `${mode === "dark" ? "Dark" : "Light"} ${c.id}` });
  }
  return out;
}
