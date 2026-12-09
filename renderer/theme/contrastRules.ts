// The contrast rules every theme variant must meet, and the pure helpers that check a palette against them.
// Used by tests/theme.test.ts and by scripts/theme-check.mjs (through scripts/lib/themeCheckEntry.ts).
import type { Contrast, ResolvedMode, ThemeId } from "../../shared/theme";
import { contrastRatio, ensureContrast } from "./color";
import { BASE_TOKENS } from "./tokenList";

export type Token = (typeof BASE_TOKENS)[number];
export type Palette = Record<Token, string>;
export type ContrastRule = { fg: Token; bg: Token; min: number; why: string };
export type RuleResult = { rule: ContrastRule; ratio: number; ok: boolean; suggest?: string };

const AA = 4.5;
const LINE = 3;

/** One entry per pair; where a pair needs both 4.5 and 3, the higher one is kept. */
export const CONTRAST_RULES: readonly ContrastRule[] = [
  { fg: "text", bg: "bg", min: AA, why: "body text" },
  { fg: "text", bg: "surface", min: AA, why: "body text" },
  { fg: "text", bg: "surface-raised", min: AA, why: "body text" },
  { fg: "text-muted", bg: "bg", min: AA, why: "muted text and control borders" },
  { fg: "text-muted", bg: "surface", min: AA, why: "muted text and control borders" },
  { fg: "text-muted", bg: "surface-raised", min: AA, why: "muted text" },
  { fg: "accent-ink", bg: "accent", min: AA, why: "text on the accent button" },
  { fg: "danger-ink", bg: "danger", min: AA, why: "text on the danger button" },
  { fg: "accent-text", bg: "surface", min: AA, why: "accent text, focus ring and selection bar" },
  { fg: "accent-text", bg: "surface-raised", min: AA, why: "accent text" },
  { fg: "accent-text", bg: "bg", min: LINE, why: "focus ring and selection bar" },
  { fg: "danger-text", bg: "bg", min: AA, why: "danger text" },
  { fg: "danger-text", bg: "surface", min: AA, why: "danger text" },
  { fg: "danger-text", bg: "surface-raised", min: AA, why: "danger text" },
  { fg: "success", bg: "surface", min: AA, why: "success text" },
  { fg: "success", bg: "surface-raised", min: AA, why: "success text" },
  { fg: "danger", bg: "surface", min: LINE, why: "danger button and status dots" },
  { fg: "danger", bg: "bg", min: LINE, why: "danger button and status dots" },
];

/** The declarations of one `[data-theme][data-mode][data-contrast]` block in a theme file, or null when it is missing. */
export function parseThemeBlock(css: string, theme: ThemeId, mode: ResolvedMode, contrast: Contrast): Record<string, string> | null {
  const sel = `\\[data-theme="${theme}"\\]\\[data-mode="${mode}"\\]\\[data-contrast="${contrast}"\\]`; // `:root[...][...], [...][...] {`: root and any element
  const block = new RegExp(`:root${sel},\\s*${sel}\\s*\\{([^}]*)\\}`).exec(css);
  if (!block) return null;
  return Object.fromEntries([...block[1].matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2]]));
}

/** Every rule against the palette; a failing one carries `suggest`, the text colour moved toward black or white until it passes. */
export function checkPalette(p: Palette): RuleResult[] {
  return CONTRAST_RULES.map((rule) => {
    const ratio = contrastRatio(p[rule.fg], p[rule.bg]);
    if (ratio >= rule.min) return { rule, ratio, ok: true };
    const bg = p[rule.bg];
    const away = contrastRatio("#000000", bg) >= contrastRatio("#ffffff", bg) ? "#000000" : "#ffffff";
    const fixed = ensureContrast(p[rule.fg], bg, away, rule.min);
    return contrastRatio(fixed, bg) >= rule.min ? { rule, ratio, ok: false, suggest: fixed } : { rule, ratio, ok: false };
  });
}

/** Soft must read with lower text contrast than hard. */
export function softBelowHard(soft: Palette, hard: Palette): boolean {
  return contrastRatio(soft.text, soft.bg) < contrastRatio(hard.text, hard.bg);
}

/** Base tokens the palette lacks and keys it has beyond them. */
export function missingOrExtraTokens(p: Record<string, string>): { missing: string[]; extra: string[] } {
  const have = Object.keys(p);
  return {
    missing: BASE_TOKENS.filter((t) => !have.includes(t)),
    extra: have.filter((k) => !(BASE_TOKENS as readonly string[]).includes(k)).sort(),
  };
}
