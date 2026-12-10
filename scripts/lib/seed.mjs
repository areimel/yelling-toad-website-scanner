// Seeds an Electron user-data profile for the screenshot harness and the e2e tests
// (CLAUDE.md, "Verifying without a person").
//   seedProfile(dir, { light, empty }) (CLI: node scripts/capture-seed.mjs <dir> [--light])
// Seeds settings only, so a capture or a test is the same on every machine: the colour mode is fixed (dark, or
// light with `light`) instead of following the OS, and the crawl settings are written out at their defaults
// (5 requests at once, no delay, robots.txt respected, external links checked; the fetch types are left off, so a crawl fetches pages only). There are no records: a crawl is
// made by the test or by `capture.mjs --crawl`. `empty` writes nothing at all.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

function write(dir, name, value) {
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(value) + "\n");
}

export function seedProfile(dirPath, { light = false, empty = false } = {}) {
  const dir = resolve(dirPath);
  mkdirSync(dir, { recursive: true });
  if (empty) return;
  write(dir, "settings", {
    version: 1,
    values: {
      mode: light ? "light" : "dark",
      crawlConcurrency: 5, crawlDelayMs: 0, crawlRespectRobots: true, crawlCheckExternal: true,
    },
  });
}
