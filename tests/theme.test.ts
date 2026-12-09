import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CONTRASTS, THEMES, WINDOW_BG, isContrast, isThemeId, resolveMode, resolveVariant, themeVariants, variantKey, parseVariantKey, variantOptions, type Contrast, type ThemeId } from "../shared/theme";
import { contrastRatio } from "../renderer/theme/color";
import { ALL_TOKENS } from "../renderer/theme/tokenList";
import { checkPalette, missingOrExtraTokens, parseThemeBlock, softBelowHard, type Palette } from "../renderer/theme/contrastRules";

function parse(theme: ThemeId, mode: "light" | "dark", contrast: Contrast): Palette {
  const css = readFileSync(resolve(__dirname, `../renderer/theme/themes/${theme}.css`), "utf8");
  const p = parseThemeBlock(css, theme, mode, contrast);
  if (!p) throw new Error(`no ${theme} ${mode} ${contrast} block`);
  return p as Palette;
}

describe.each(themeVariants())("$theme $label", ({ theme, mode, contrast }) => {
  const p = parse(theme, mode, contrast);

  it("defines every base token and nothing else", () => {
    expect(missingOrExtraTokens(p)).toEqual({ missing: [], extra: [] });
  });
  it("window background matches --bg", () => {
    expect(WINDOW_BG[theme][mode][contrast].toLowerCase()).toBe(p.bg.toLowerCase());
  });
  it.each(checkPalette(p).map((r) => [`${r.rule.fg} on ${r.rule.bg} >= ${r.rule.min} (${r.rule.why})`, r] as const))("%s", (_name, r) => {
    expect(r.ratio).toBeGreaterThanOrEqual(r.rule.min);
  });
});

describe("checkPalette", () => {
  const good = parse("kraft", "dark", "hard");
  it("passes a real palette", () => {
    expect(checkPalette(good).every((r) => r.ok && r.suggest === undefined)).toBe(true);
  });
  it("flags a failing pair and suggests a colour that passes", () => {
    const bad = { ...good, "surface-raised": "#45403d", text: "#5a5550" };
    const failed = checkPalette(bad).filter((r) => !r.ok);
    expect(failed.length).toBeGreaterThan(0);
    for (const r of failed) {
      expect(r.ratio).toBeLessThan(r.rule.min);
      expect(r.suggest).toBeDefined();
      expect(contrastRatio(r.suggest!, bad[r.rule.bg])).toBeGreaterThanOrEqual(r.rule.min);
    }
  });
});

describe.each(THEMES.map((t) => t.id))("%s soft vs hard", (theme) => {
  it.each(["light", "dark"] as const)("%s soft has lower text contrast than hard", (mode) => {
    expect(softBelowHard(parse(theme, mode, "soft"), parse(theme, mode, "hard"))).toBe(true);
  });
});

describe("token list", () => {
  const declared = (file: string): string[] => {
    const css = readFileSync(resolve(__dirname, `../renderer/theme/${file}`), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    return [...css.matchAll(/(?:^|[{;\s])--([a-z0-9-]+)\s*:/g)].map((m) => m[1]);
  };
  it("matches the custom properties declared in tokens.css and the theme files", () => {
    const found = new Set([...declared("tokens.css"), ...THEMES.flatMap((t) => declared(`themes/${t.id}.css`))]);
    expect([...found].sort()).toEqual([...new Set(ALL_TOKENS)].sort());
  });
  it("lists no token twice", () => {
    expect(new Set(ALL_TOKENS).size).toBe(ALL_TOKENS.length);
  });
});

describe("theme helpers", () => {
  it("knows the theme ids", () => {
    expect(isThemeId("kraft")).toBe(true);
    expect(isThemeId("neon")).toBe(false);
    expect(isThemeId("gruvbox")).toBe(true);
    expect(isThemeId("kojima")).toBe(true);
  });
  it("resolves the mode", () => {
    expect(resolveMode("system", true)).toBe("dark");
    expect(resolveMode("system", false)).toBe("light");
    expect(resolveMode("light", true)).toBe("light");
  });
  it("knows the contrasts", () => {
    expect(CONTRASTS.map((c) => c.id)).toEqual(["soft", "hard"]);
    expect(isContrast("soft")).toBe(true);
    expect(isContrast("medium")).toBe(false);
  });
  it("resolves the variant from the mode and the contrast of that mode", () => {
    const s = { mode: "system", lightTheme: "kraft", darkTheme: "kraft", lightContrast: "soft", darkContrast: "hard" } as const;
    expect(resolveVariant(s, true)).toEqual({ theme: "kraft", mode: "dark", contrast: "hard" });
    expect(resolveVariant(s, false)).toEqual({ theme: "kraft", mode: "light", contrast: "soft" });
    expect(resolveVariant({ ...s, mode: "light" }, true)).toEqual({ theme: "kraft", mode: "light", contrast: "soft" });
  });
  it("picks the theme of the mode in force", () => {
    const t = THEMES[THEMES.length - 1].id;
    const s = { mode: "dark", lightTheme: THEMES[0].id, darkTheme: t, lightContrast: "soft", darkContrast: "hard" } as const;
    expect(resolveVariant(s, false).theme).toBe(t);
    expect(resolveVariant({ ...s, mode: "light" }, true).theme).toBe(THEMES[0].id);
  });
  it("round-trips variant keys and rejects junk", () => {
    expect(variantKey("kraft", "soft")).toBe("kraft:soft");
    for (const t of THEMES) for (const c of CONTRASTS) expect(parseVariantKey(variantKey(t.id, c.id))).toEqual({ theme: t.id, contrast: c.id });
    for (const junk of ["", "kraft", "kraft:medium", "nope:soft", "kraft:soft:x", 4, null, undefined]) expect(parseVariantKey(junk)).toBeNull();
  });
  it("lists a dropdown option per theme and contrast", () => {
    const o = variantOptions();
    expect(o).toHaveLength(THEMES.length * CONTRASTS.length);
    expect(o).toContainEqual({ value: "kraft:soft", label: "Kraft, soft" });
    expect(o).toContainEqual({ value: "kraft:hard", label: "Kraft, hard" });
  });
  it("lists every theme, mode and contrast", () => {
    const v = themeVariants();
    expect(v).toHaveLength(THEMES.length * 2 * CONTRASTS.length);
    expect(v.map((x) => x.label)).toContain("Dark hard");
    expect(v.map((x) => x.label)).toContain("Light soft");
  });
});
