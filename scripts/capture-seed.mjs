// Seeds an Electron user-data profile for the screenshot harness (CLAUDE.md, "Verifying without a person").
//   node scripts/capture-seed.mjs <dir> [--light]
// Writes notes.json, tasks.json and snippets.json (fixed ids and times, so runs match) and, with --light,
// a settings.json that sets mode light. The data lives in scripts/lib/seed.mjs.
import { resolve } from "node:path";
import { seedProfile } from "./lib/seed.mjs";

const args = process.argv.slice(2);
const light = args.includes("--light");
const dirArg = args.find((a) => !a.startsWith("--"));
if (!dirArg) {
  console.error("usage: node scripts/capture-seed.mjs <dir> [--light]");
  process.exit(2);
}
const dir = resolve(dirArg);
seedProfile(dir, { light });
console.log(`profile: ${dir}`);
