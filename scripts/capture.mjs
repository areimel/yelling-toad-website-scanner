#!/usr/bin/env node
// Run one screenshot capture (see electron/devCapture.ts) inside a nested X display (Xephyr, or Xvfb when Xephyr is missing), so test windows never
// open on the desktop itself: one Xephyr window holds them all and they cannot take keyboard focus.
//
//   node scripts/capture.mjs --out shot.png [--size 1280x800] [--seed | --seed-light | --empty | --profile <dir>]
//                            [--link app-template://open/notes] [--eval '<js>'] [--delay 4000] [--keys /,Down]
//   node scripts/capture.mjs --stop        shut the nested display down
//
// Build first: pnpm exec vite build --configLoader runner && pnpm build:electron
// The nested display starts on the first run and stays up. Where it opens and how big it is:
//   APP_CAPTURE_SCREEN=1680x1000            (WxH, or WxH+X+Y for Xephyr; the default is 1680x1000)
//   APP_CAPTURE_XVFB=1                      (use Xvfb even when Xephyr is installed; CI=1 does the same)
//   APP_CAPTURE_DISPLAY=77                  (X display number)
// Captures run one at a time (a lock makes concurrent callers wait); --size may not exceed the nested screen.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DISPLAY_NUM, PREFIX, displayEnv, SCREEN_SIZE, dropLock, ensureDisplay, stopDisplay, takeLock } from "./lib/display.mjs";
import { seedProfile } from "./lib/seed.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VALUE_FLAGS = new Set(["out", "size", "profile", "link", "eval", "delay", "keys"]);
const SWITCHES = new Set(["seed", "seed-light", "empty", "stop"]);   // --seed is the default, accepted for clarity

function fail(message) {
  console.error(`capture: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) fail(`unexpected argument ${a}`);
    const key = a.slice(2);
    if (VALUE_FLAGS.has(key)) {
      if (i + 1 >= argv.length) fail(`--${key} needs a value`);
      o[key] = argv[++i];
    } else if (SWITCHES.has(key)) o[key] = true;
    else fail(`unknown option ${a}`);
  }
  return o;
}

// Ctrl-C reaches Electron too; once it has gone the handler runs, so the lock never outlives the run.
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { dropLock(); process.exit(130); });

function makeProfile(o) {
  if (o.profile) return resolve(o.profile);
  const dir = mkdtempSync(join(tmpdir(), `${PREFIX}-capture-`));
  if (o.empty) return dir;
  try {
    seedProfile(dir, { light: Boolean(o["seed-light"]) });
  } catch (e) {
    fail(`seeding the profile failed: ${e.message}`);
  }
  return dir;
}

const o = parseArgs(process.argv.slice(2));
if (o.stop) {
  console.log(`capture: ${stopDisplay()}`);
  process.exit(0);
}
if (!o.out) fail("--out <png> is required");
const size = o.size || "1280x800";
const [w, h] = size.split("x").map(Number);
const [sw, sh] = SCREEN_SIZE;
if (!(w > 0 && h > 0)) fail(`bad --size ${size}`);
if (w > sw || h > sh) fail(`--size ${size} is larger than the nested screen ${sw}x${sh}`);

// The lock first: two users starting a cold display at once would stop each other's server.
try {
  await takeLock();
  await ensureDisplay();
} catch (e) {
  dropLock();
  fail(e.message);
}
const profile = makeProfile(o);

// Only the nested display is reachable: no Wayland socket, X11 forced.
const env = { ...process.env, ...displayEnv(), APP_CAPTURE: resolve(o.out), APP_CAPTURE_SIZE: size, APP_CAPTURE_DELAY: o.delay || "4000" };
delete env.WAYLAND_DISPLAY;
if (o.eval) env.APP_CAPTURE_EVAL = o.eval;
if (o.keys) env.APP_CAPTURE_KEYS = o.keys;

const electron = join(ROOT, "node_modules/.bin/electron");
const args = ["--no-sandbox", "--ozone-platform=x11", `--user-data-dir=${profile}`, ROOT, ...(o.link ? [o.link] : [])];
let run;
try {
  run = spawnSync(electron, args, { cwd: ROOT, env, encoding: "utf8", timeout: 120000 });
} finally {
  dropLock();
}
const lines = `${run.stdout ?? ""}${run.stderr ?? ""}`.split("\n").filter((l) => /^\[(eval|eval error|capture error)\]/.test(l));
for (const l of lines) console.log(l);
if (!existsSync(resolve(o.out))) fail(`no screenshot was written (exit ${run.status})`);
console.log(`capture: ${resolve(o.out)}`);
