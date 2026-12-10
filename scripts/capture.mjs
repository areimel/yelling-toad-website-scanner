#!/usr/bin/env node
// Run one screenshot capture (see electron/devCapture.ts) inside a nested X display (Xephyr, or Xvfb when Xephyr is missing), so test windows never
// open on the desktop itself: one Xephyr window holds them all and they cannot take keyboard focus.
//
//   node scripts/capture.mjs --out shot.png [--size 1280x800] [--seed | --seed-light | --empty | --profile <dir>]
//                            [--link yelling-toad://settings] [--eval '<js>'] [--delay 4000] [--keys /,Down]
//                            [--fixture-site] [--crawl <path-or-url> [--crawl-mode raw|rendered]]
//   node scripts/capture.mjs --stop        shut the nested display down
//
// --fixture-site   starts the local test site (scripts/lib/fixtureSite.mjs) for the length of the capture and replaces the
//                  literal token {{SITE}} (its URL, http://127.0.0.1:<port>) in --link, --eval and --crawl.
// --crawl <addr>   after the page loads, starts a crawl of <addr> through the page (window.app.invoke("crawl:start")), waits
//                  until crawl:active is null or 30 s pass, then screenshots the crawler sheet showing that crawl (a path such
//                  as /about is joined to the fixture site and needs --fixture-site). Without --link, --crawl opens the crawler
//                  sheet first (yelling-toad://open/crawler), which follows the crawl by itself; an --eval then runs after the
//                  crawl. Without --link and without --crawl the app opens on Home (its start screen). --crawl-mode rendered
//                  crawls with the hidden browser (default raw). Use --empty or --seed (settings only).
//   node scripts/capture.mjs --out shot.png --empty --fixture-site --crawl '{{SITE}}/' --delay 4000
//
// Build first: pnpm exec vite build --configLoader runner && pnpm build:electron
// The nested display starts on the first run and stays up. Where it opens and how big it is:
//   APP_CAPTURE_SCREEN=1680x1000            (WxH, or WxH+X+Y for Xephyr; the default is 1680x1000)
//   APP_CAPTURE_XVFB=1                      (use Xvfb even when Xephyr is installed; CI=1 does the same)
//   APP_CAPTURE_DISPLAY=77                  (X display number)
// Captures run one at a time (a lock makes concurrent callers wait); --size may not exceed the nested screen.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DISPLAY_NUM, PREFIX, displayEnv, SCREEN_SIZE, dropLock, ensureDisplay, stopDisplay, takeLock } from "./lib/display.mjs";
import { seedProfile } from "./lib/seed.mjs";
import { startFixtureSite } from "./lib/fixtureSite.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VALUE_FLAGS = new Set(["out", "size", "profile", "link", "eval", "delay", "keys", "crawl", "crawl-mode"]);
const SWITCHES = new Set(["seed", "seed-light", "empty", "stop", "fixture-site"]);   // --seed is the default, accepted for clarity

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
if (o["crawl-mode"] && o["crawl-mode"] !== "raw" && o["crawl-mode"] !== "rendered") { dropLock(); fail("--crawl-mode is raw or rendered"); }
if (o["crawl-mode"] && !o.crawl) { dropLock(); fail("--crawl-mode needs --crawl"); }
const site = o["fixture-site"] ? await startFixtureSite() : null;
const token = (text) => (text === undefined ? text : text.replaceAll("{{SITE}}", site ? site.url : "{{SITE}}"));
const stopSite = async () => { await site?.close().catch(() => undefined); };
if (o.crawl && !site && (o.crawl.startsWith("/") || o.crawl.includes("{{SITE}}"))) {
  dropLock();
  fail("--crawl with a path or {{SITE}} needs --fixture-site");
}
const profile = makeProfile(o);

// What --crawl runs in the page: wait for the sheet, start the crawl, wait for it to end, make sure a crawl is on screen.
function crawlScript(address, mode) {
  const url = address.startsWith("/") ? `${site.url}${address}` : address;
  return `(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 40 && !document.querySelector('input[type=url]'); i++) await sleep(250);
    const { crawlId } = await window.app.invoke("crawl:start", { url: ${JSON.stringify(url)}, mode: ${JSON.stringify(mode)} });
    await sleep(500);
    for (let i = 0; i < 120 && (await window.app.invoke("crawl:active")) !== null; i++) await sleep(250);
    await sleep(800);
    if (!document.querySelector('[role=grid]')) {
      const open = document.querySelector('ul[aria-label=Crawls] button');
      if (open) { open.click(); await sleep(1200); }
    }
    return { crawlId, active: await window.app.invoke("crawl:active") !== null };
  })()`;
}

// Only the nested display is reachable: no Wayland socket, X11 forced.
const env = { ...process.env, ...displayEnv(), APP_CAPTURE: resolve(o.out), APP_CAPTURE_SIZE: size, APP_CAPTURE_DELAY: o.delay || "4000" };
delete env.WAYLAND_DISPLAY;
let evalJs = token(o.eval);
if (o.crawl) {
  const crawl = crawlScript(token(o.crawl), o["crawl-mode"] ?? "raw");
  evalJs = evalJs ? `${crawl}.then(async (crawled) => ({ crawled, eval: await (${evalJs}) }))` : crawl;
}
if (evalJs) env.APP_CAPTURE_EVAL = evalJs;
const link = token(o.link) ?? (o.crawl ? "yelling-toad://open/crawler" : undefined);
if (o.keys) env.APP_CAPTURE_KEYS = o.keys;

const electron = join(ROOT, "node_modules/.bin/electron");
const args = ["--no-sandbox", "--ozone-platform=x11", `--user-data-dir=${profile}`, ROOT, ...(link ? [link] : [])];
// Asynchronous, not spawnSync: the fixture site is served by this process.
let run;
try {
  run = await new Promise((done) => {
    const child = spawn(electron, args, { cwd: ROOT, env });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    const timer = setTimeout(() => child.kill("SIGKILL"), 120000);
    child.on("close", (status) => { clearTimeout(timer); done({ stdout: out, stderr: "", status }); });
  });
} finally {
  dropLock();
  await stopSite();
}
const lines = `${run.stdout ?? ""}${run.stderr ?? ""}`.split("\n").filter((l) => /^\[(eval|eval error|capture error)\]/.test(l));
for (const l of lines) console.log(l);
if (!existsSync(resolve(o.out))) fail(`no screenshot was written (exit ${run.status})`);
console.log(`capture: ${resolve(o.out)}`);
