// Seeds an Electron user-data profile for the screenshot harness and the e2e tests
// (CLAUDE.md, "Verifying without a person").
//   seedProfile(dir, { light, empty }) (CLI: node scripts/capture-seed.mjs <dir> [--light])
// Writes notes.json (5 notes), tasks.json (6 tasks, 3 done) and snippets.json (3 snippets) as `{version, items}`
// collection envelopes, and with `light` a settings.json that sets mode light. With `empty` it writes
// nothing (a fresh profile). Ids are 16 hex characters and times are fixed, so runs match.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const T0 = Date.UTC(2026, 10, 20, 9, 0, 0);   // fixed "now" for the seed
const HOUR = 3_600_000;

const id = (prefix, n) => `${prefix}${String(n).padStart(15, "0")}`;
const stamp = (i) => ({ createdAt: T0 - (20 - i) * HOUR, updatedAt: T0 - (10 - i) * HOUR });

export const NOTES = [
  ["Welcome to the template", "Each sheet teaches one desktop skill.", true],
  ["Shopping list", "Coffee\nOats\nLemons", false],
  ["Meeting notes", "Agree the release date and who writes the changelog.", false],
  ["Ideas", "A tray menu for the timer.\nDrag and drop into the editor.", false],
  ["Reading queue", "Electron security checklist.", false],
].map(([title, body, pinned], i) => ({ id: id("a", i + 1), title, body, pinned, ...stamp(i) }));

export const TASKS = [
  ["Write the release notes", false, "2027-01-15"],
  ["Review the pull request", false, null],
  ["Book the dentist", true, null],
  ["Pay the invoice", true, "2026-11-18"],
  ["Back up the data folder", false, "2027-02-01"],
  ["Tidy the desk", true, null],
].map(([title, done, due], i) => ({ id: id("b", i + 1), title, done, due, ...stamp(i) }));

export const SNIPPETS = [
  ["Email sign-off", "Kind regards,\nAlec"],
  ["Meeting link", "https://example.com/meet/standup"],
  ["Lorem ipsum", "Lorem ipsum dolor sit amet, consectetur adipiscing elit."],
].map(([label, text], i) => ({ id: id("c", i + 1), label, text, ...stamp(i) }));

function write(dir, name, value) {
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(value) + "\n");
}

export function seedProfile(dirPath, { light = false, empty = false } = {}) {
  const dir = resolve(dirPath);
  mkdirSync(dir, { recursive: true });
  if (empty) return;
  write(dir, "notes", { version: 1, items: NOTES });
  write(dir, "tasks", { version: 1, items: TASKS });
  write(dir, "snippets", { version: 1, items: SNIPPETS });
  if (light) write(dir, "settings", { version: 1, values: { mode: "light" } });
}
