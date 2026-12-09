// Seeds an Electron user-data profile for the screenshot harness and the e2e tests
// (CLAUDE.md, "Verifying without a person").
//   seedProfile(dir, { light, empty }) (CLI: node scripts/capture-seed.mjs <dir> [--light])
// Writes nothing but, with `light`, a settings.json that sets mode light: there are no demo records any more,
// and a crawl is not seeded yet. Tests that need records create them through the app's own IPC.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

function write(dir, name, value) {
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(value) + "\n");
}

export function seedProfile(dirPath, { light = false, empty = false } = {}) {
  const dir = resolve(dirPath);
  mkdirSync(dir, { recursive: true });
  if (empty) return;
  if (light) write(dir, "settings", { version: 1, values: { mode: "light" } });
}
