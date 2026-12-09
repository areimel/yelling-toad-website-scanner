// The nested X display (Xephyr, or Xvfb as a fallback) every capture and e2e window runs in, and the lock that serialises users of it.
// No top-level side effects: importing this starts nothing.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const DISPLAY_NUM = process.env.APP_CAPTURE_DISPLAY || "77";
const SCREEN = process.env.APP_CAPTURE_SCREEN || "1680x1000";
// brand.ts is TypeScript and this file runs under plain node (and Playwright's CJS loader, so no import.meta),
// so the name is read from it as text, found by walking up from the working directory.
function readBrand() {
  for (let dir = process.cwd(), prev = ""; dir !== prev; prev = dir, dir = dirname(dir)) {
    const file = join(dir, "shared", "brand.ts");
    if (existsSync(file)) return readFileSync(file, "utf8");
  }
  return "";
}
const BRAND = readBrand();
const field = (key) => BRAND.match(new RegExp(`${key}:\\s*"([^"]+)"`))?.[1];
export const PREFIX = field("packageName") || "app";
const TITLE = `${field("name") || "App"} test windows`;
const SOCKET = `/tmp/.X11-unix/X${DISPLAY_NUM}`;
const LOCK = join(tmpdir(), `${PREFIX}-capture-${DISPLAY_NUM}.lock`);
// The server only admits clients holding this cookie (no "-ac"), so other local users cannot draw on or read the
// nested screen. The file is created owner-only; clients find it through XAUTHORITY (see displayEnv).
const AUTH = join(tmpdir(), `${PREFIX}-xauth-${DISPLAY_NUM}`);

/** DISPLAY and XAUTHORITY for a process that should draw on the nested display. */
export function displayEnv() {
  return { DISPLAY: `:${DISPLAY_NUM}`, XAUTHORITY: AUTH };
}

function writeCookie() {
  rmSync(AUTH, { force: true });
  writeFileSync(AUTH, "", { mode: 0o600, flag: "wx" });   // wx: never follow a file or link planted at the path
  const r = spawnSync("xauth", ["-f", AUTH, "add", `:${DISPLAY_NUM}`, ".", randomBytes(16).toString("hex")], { stdio: "ignore" });
  if (r.status !== 0) throw new Error("xauth is not installed or failed (Debian/Ubuntu: xauth)");
}

export const SCREEN_SIZE = SCREEN.split("+")[0].split("x").map(Number);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** True when an X server answers on the nested display (a socket file alone can be a crashed server's). */
export function displayAlive() {
  if (!existsSync(SOCKET) || !existsSync(AUTH)) return false;
  return spawnSync("xdpyinfo", ["-display", `:${DISPLAY_NUM}`], { stdio: "ignore", env: { ...process.env, ...displayEnv() } }).status === 0;
}

function clearDeadDisplay() {
  rmSync(SOCKET, { force: true });
  rmSync(`/tmp/.X${DISPLAY_NUM}-lock`, { force: true });
}

/** Starts the nested display when it is not up. Throws an Error with a readable message on failure. */
export async function ensureDisplay() {
  if (displayAlive()) return;
  // Not answering us: a crashed server, or one started without our cookie. Stop it and start clean.
  spawnSync("pkill", ["-f", `^(Xephyr|Xvfb) :${DISPLAY_NUM} `]);
  clearDeadDisplay();
  const has = (bin) => spawnSync("sh", ["-c", `command -v ${bin}`], { stdio: "ignore" }).status === 0;
  const wantXvfb = process.env.APP_CAPTURE_XVFB === "1" || Boolean(process.env.CI);
  const useXephyr = has("Xephyr") && !wantXvfb;
  if (!useXephyr && !has("Xvfb")) throw new Error("neither Xephyr nor Xvfb is installed (Debian/Ubuntu: xserver-xephyr, xvfb)");
  writeCookie();
  const [size] = SCREEN.split("+");
  const [bin, args] = useXephyr
    ? ["Xephyr", [`:${DISPLAY_NUM}`, "-screen", SCREEN, "-auth", AUTH, "-nolisten", "tcp", "-br", "-no-host-grab", "-title", TITLE]]
    : ["Xvfb", [`:${DISPLAY_NUM}`, "-screen", "0", `${size}x24`, "-auth", AUTH, "-nolisten", "tcp"]];
  const child = spawn(bin, args, { detached: true, stdio: "ignore" });
  child.unref();
  for (let i = 0; i < 50 && !displayAlive(); i++) await sleep(100);
  if (!displayAlive()) throw new Error(`the nested display :${DISPLAY_NUM} did not start`);
  await sleep(300);
}

function lockOwnerAlive() {
  try {
    process.kill(Number(readFileSync(join(LOCK, "pid"), "utf8")), 0);
    return true;
  } catch (e) {
    return e?.code === "EPERM";
  }
}

let locked = false;

/** One window user at a time, whoever asks: wait for the lock. A lock whose owner process is gone is taken over. */
export async function takeLock() {
  for (let i = 0; i < 1500; i++) {
    try {
      mkdirSync(LOCK);
      writeFileSync(join(LOCK, "pid"), String(process.pid));
      locked = true;
      return;
    } catch {
      await sleep(200);   // also gives a new owner time to write its pid before anyone judges the lock dead
      if (existsSync(LOCK) && !lockOwnerAlive()) rmSync(LOCK, { recursive: true, force: true });
    }
  }
  throw new Error("another window user held the display lock for five minutes");
}

export function dropLock() {
  if (locked) rmSync(LOCK, { recursive: true, force: true });
  locked = false;
}

/** Returns a message; the caller prints it. */
export function stopDisplay() {
  const r = spawnSync("pkill", ["-f", `^(Xephyr|Xvfb) :${DISPLAY_NUM} `]);
  clearDeadDisplay();
  rmSync(AUTH, { force: true });
  return r.status === 0 ? `stopped display :${DISPLAY_NUM}` : `display :${DISPLAY_NUM} was not running`;
}
