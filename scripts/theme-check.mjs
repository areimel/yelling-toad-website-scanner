// node scripts/theme-check.mjs [theme-id]: checks every theme (or one) against the contrast rules in renderer/theme/contrastRules.ts.
import { build } from "esbuild";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const result = await build({
  entryPoints: [join(root, "scripts/lib/themeCheckEntry.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  logLevel: "error",
});

const dir = mkdtempSync(join(tmpdir(), "theme-check-"));
let code = 1;
try {
  const file = join(dir, "entry.mjs");
  writeFileSync(file, result.outputFiles[0].text);
  const mod = await import(pathToFileURL(file).href);
  code = mod.run(root, process.argv.slice(2));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(code);
