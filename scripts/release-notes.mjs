// node scripts/release-notes.mjs <version> [--title]: prints the release notes for a version from CHANGELOG.md
// (or, with --title, the release title). Exits 1 with a message when the version has no changelog section.
import { build } from "esbuild";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const wantTitle = args.includes("--title");
const version = args.find((a) => !a.startsWith("--"));
if (!version) {
  console.error("Usage: node scripts/release-notes.mjs <version> [--title]");
  process.exit(2);
}

const result = await build({
  entryPoints: [join(root, "shared/releaseNotes.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  logLevel: "error",
});

const dir = mkdtempSync(join(tmpdir(), "release-notes-"));
let code = 0;
try {
  const file = join(dir, "entry.mjs");
  writeFileSync(file, result.outputFiles[0].text);
  const mod = await import(pathToFileURL(file).href);
  const md = readFileSync(join(root, "CHANGELOG.md"), "utf8");
  if (wantTitle) {
    const entry = mod.findEntry(md, version);
    if (!entry) throw new Error(`CHANGELOG.md has no section for version ${version}`);
    process.stdout.write(`${mod.releaseTitle(entry)}\n`);
  } else {
    process.stdout.write(mod.releaseNotes(md, version));
  }
} catch (e) {
  console.error(`release-notes: ${e instanceof Error ? e.message : String(e)}`);
  code = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(code);
