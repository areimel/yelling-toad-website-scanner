// Every design token by name (no leading "--"), grouped as tokens.css and the theme files declare them.
// tests/theme.test.ts checks this list against the CSS in both directions, so a token is added here and in CSS together.

/** The 13 colour tokens every theme sets for each mode and contrast (themes/*.css). */
export const BASE_TOKENS = [
  "bg", "surface", "surface-raised", "text", "text-muted", "line", "accent", "accent-text", "accent-ink",
  "danger", "danger-ink", "danger-text", "success",
] as const;

/** Colours derived from the base tokens (tokens.css), so they follow the theme and the accent override. */
export const DERIVED_TOKENS = [
  "hover", "selected", "scrim", "grid", "control-border", "focus", "media-bg", "media-ink",
] as const;

export const FONT_SIZES = ["fs-xs", "fs-sm", "fs-md", "fs-lg", "fs-xl", "fs-2xl", "fs-3xl", "fs-display"] as const;
export const FONT_WEIGHTS = ["fw-regular", "fw-medium", "fw-bold"] as const;
export const SPACES = ["sp-1", "sp-2", "sp-3", "sp-4", "sp-5", "sp-6", "sp-7"] as const;

/** Everything else: faces, line heights, shape, layers, motion, shell sizes, shadow. */
export const OTHER_TOKENS = [
  "font-text", "font-display", "font-mono",
  "lh-tight", "lh-body",
  "r", "r-pill", "line-w", "focus-w", "focus-offset", "control-h", "select-bar", "row-h", "bullet",
  "z-base", "z-chrome", "z-popover", "z-dialog", "z-toast",
  "dur-fast", "dur", "ease",
  "titlebar-h", "rail-w", "footer-h", "content-max",
  "shadow-float",
] as const;

export const ALL_TOKENS: readonly string[] = [
  ...BASE_TOKENS, ...DERIVED_TOKENS, ...FONT_SIZES, ...FONT_WEIGHTS, ...SPACES, ...OTHER_TOKENS,
];
