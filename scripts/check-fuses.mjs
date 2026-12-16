// Reads the fuses of a packaged binary and fails when one is not as electron-builder.yml (electronFuses) says.
// Usage: node scripts/check-fuses.mjs [path to the binary]   (default release/linux-unpacked/yelling-toad)
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const WANT = {
  RunAsNode: true,                              // the CLI wrapper needs it (docs/guides/cli-packaging.md)
  EnableCookieEncryption: true,
  EnableNodeOptionsEnvironmentVariable: false,
  EnableNodeCliInspectArguments: false,
  OnlyLoadAppFromAsar: true,
  GrantFileProtocolExtraPrivileges: false,
};
const bin = process.argv[2] ?? "release/linux-unpacked/yelling-toad";
const store = join("node_modules", ".pnpm");
const dir = readdirSync(store).find((n) => n.startsWith("@electron+fuses@"));
if (!dir) { console.error("@electron/fuses is not installed"); process.exit(2); }
const out = execFileSync("node", [join(store, dir, "node_modules", "@electron", "fuses", "dist", "bin.js"), "read", "--app", bin], { encoding: "utf8" });
const state = new Map([...out.matchAll(/^\s+(\w+) is (Enabled|Disabled)/gm)].map((m) => [m[1], m[2] === "Enabled"]));
let bad = 0;
for (const [name, want] of Object.entries(WANT)) {
  const ok = state.get(name) === want;
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name} ${state.get(name) ? "on" : "off"} (want ${want ? "on" : "off"})`);
}
process.exit(bad === 0 ? 0 : 1);
