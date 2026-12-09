// Bundled by scripts/theme-check.mjs (esbuild) and run in Node: checks the theme files against the contrast rules.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { THEMES, WINDOW_BG, themeVariants } from "../../shared/theme";
import { checkPalette, missingOrExtraTokens, parseThemeBlock, softBelowHard, type Palette } from "../../renderer/theme/contrastRules";

/** Prints the report for the ids in `args` (all themes when empty) and returns the exit code. */
export function run(root: string, args: string[]): number {
  const ids: string[] = THEMES.map((t) => t.id);
  if (args.length > 0 && !ids.includes(args[0])) {
    console.log(`Unknown theme "${args[0]}". Known themes: ${ids.join(", ")}`);
    return 1;
  }
  const wanted = args.length > 0 ? [args[0]] : ids;
  let anyFailed = false;
  for (const id of wanted) {
    const css = readFileSync(resolve(root, `renderer/theme/themes/${id}.css`), "utf8");
    let checks = 0;
    let failed = 0;
    const palettes: Record<string, Palette> = {};
    for (const v of themeVariants().filter((x) => x.theme === id)) {
      const name = `${id} ${v.label}`;
      console.log(`\n${name}`);
      const p = parseThemeBlock(css, v.theme, v.mode, v.contrast);
      checks++;
      if (!p) { failed++; console.log("  FAIL no block found in the theme file"); continue; }
      palettes[`${v.mode}:${v.contrast}`] = p as Palette;
      const { missing, extra } = missingOrExtraTokens(p);
      checks++;
      if (missing.length || extra.length) { failed++; console.log(`  FAIL tokens: missing [${missing.join(", ")}] extra [${extra.join(", ")}]`); }
      checks++;
      const win = WINDOW_BG[v.theme][v.mode][v.contrast];
      if (win.toLowerCase() !== (p.bg ?? "").toLowerCase()) { failed++; console.log(`  FAIL WINDOW_BG ${win} does not match --bg ${p.bg}`); }
      const results = checkPalette(p as Palette);
      const w = Math.max(...results.map((r) => `${r.rule.fg} / ${r.rule.bg}`.length));
      for (const r of results) {
        checks++;
        if (!r.ok) failed++;
        const pair = `${r.rule.fg} / ${r.rule.bg}`.padEnd(w);
        const tail = r.ok ? "ok" : `FAIL${r.suggest ? `  try ${r.suggest}` : ""}  (${r.rule.why})`;
        console.log(`  ${pair}  ${r.ratio.toFixed(1).padStart(5)}  >= ${r.rule.min.toFixed(1)}  ${tail}`);
      }
    }
    for (const mode of ["light", "dark"]) {
      const soft = palettes[`${mode}:soft`];
      const hard = palettes[`${mode}:hard`];
      if (!soft || !hard) continue;
      checks++;
      const ok = softBelowHard(soft, hard);
      if (!ok) failed++;
      console.log(`\n${id} ${mode}: soft text contrast below hard  ${ok ? "ok" : "FAIL"}`);
    }
    console.log(`\n${id}: ${checks} checks, ${failed} failed`);
    if (failed > 0) anyFailed = true;
  }
  return anyFailed ? 1 : 0;
}
