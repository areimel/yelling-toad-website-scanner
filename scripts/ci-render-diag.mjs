// TEMPORARY diagnostic for the render host's SIGSEGV on GitHub's runner. Starts the host under several flag sets,
// five times each, and prints how each start ended. Removed once the cause is known.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const electron = createRequire(import.meta.url)("electron");
const BASE = ["--render-host", "--headless", "--disable-gpu", "--no-sandbox"];
const SETS = {
  "current": BASE,
  "ozone-headless": [...BASE, "--ozone-platform=headless"],
  "no-shm": [...BASE, "--disable-dev-shm-usage"],
  "in-process-gpu": [...BASE, "--in-process-gpu"],
  "no-disable-gpu": ["--render-host", "--headless", "--no-sandbox"],
  "swiftshader": ["--render-host", "--headless", "--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader"],
  "logging": [...BASE, "--enable-logging=stderr", "--v=1"],
};

function start(flags) {
  return new Promise((done) => {
    const dir = mkdtempSync(join(tmpdir(), "yt-diag-"));
    const t = Date.now();
    const child = spawn(electron, [root, ...flags, `--user-data-dir=${dir}`], { stdio: ["ignore", "pipe", "pipe", "ipc"] });
    let err = "";
    let ready = false;
    child.stdout.on("data", (d) => { err += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("message", (m) => { if (m && m.t === "ready") { ready = true; child.disconnect(); } });
    const timer = setTimeout(() => child.kill("SIGKILL"), 20_000);
    child.on("exit", (code, signal) => {
      clearTimeout(timer);
      rmSync(dir, { recursive: true, force: true });
      done({ ready, code, signal, ms: Date.now() - t, err });
    });
  });
}

console.log(`electron ${electron}\nDISPLAY=${process.env.DISPLAY ?? "(unset)"} XDG_RUNTIME_DIR=${process.env.XDG_RUNTIME_DIR ?? "(unset)"} DBUS=${process.env.DBUS_SESSION_BUS_ADDRESS ?? "(unset)"}`);
for (const [name, flags] of Object.entries(SETS)) {
  const results = [];
  for (let i = 0; i < 5; i++) results.push(await start(flags));
  const ok = results.filter((r) => r.ready).length;
  console.log(`\n== ${name}: ready ${ok}/5  ${results.map((r) => `${r.ready ? "ok" : r.signal ?? r.code}@${r.ms}ms`).join(" ")}`);
  const bad = results.find((r) => !r.ready);
  if (bad) console.log(bad.err.split("\n").slice(-25).map((l) => "   " + l.slice(0, 300)).join("\n"));
}
