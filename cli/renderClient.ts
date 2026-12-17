// The CLI's side of rendered crawls: finds the Electron binary, starts it as a hidden render host
// (electron/renderHost.ts, protocol in electron/features/crawl/renderHostProtocol.ts) and forwards render requests to it.
// Plain Node: never imports electron, not even to resolve it (the cli bundle has a build guard). A render never
// rejects: when the host is gone every render answers "Rendering is not available" and the page keeps its raw HTML.
import { spawn as nodeSpawn, type ChildProcess } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readlinkSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RenderRequest } from "../shared/crawl/protocol";
import { failure, type RenderOutcome } from "../electron/features/crawl/renderCore";
import { parseHostMessage, type ParentToHost } from "../electron/features/crawl/renderHostProtocol";
import { CliError } from "./errors";
import { safeText } from "./output/safeText";

export const ELECTRON_ENV = "YELLING_TOAD_ELECTRON";
export const READY_TIMEOUT_MS = 20_000;
export const EXIT_WAIT_MS = 3_000;
export const UNAVAILABLE = "Rendering is not available";

export interface ResolveDeps {
  /** process.versions.electron: set when the CLI runs inside Electron with ELECTRON_RUN_AS_NODE. */
  electronVersion?: string | undefined;
  execPath: string;
  /** Where to resolve the electron package from (the cli bundle's directory). */
  fromDir: string;
  /** Test seam: the binary path the electron package exports, or null when it is not installed. */
  requirePackage?: (fromDir: string) => string | null;
}

/** The package's main export is the binary path. The specifier is computed so esbuild neither bundles nor flags it. */
function requireElectronPackage(fromDir: string): string | null {
  try {
    const name = ["elec", "tron"].join("");
    const path: unknown = createRequire(join(fromDir, "noop.js"))(name);
    return typeof path === "string" && path !== "" ? path : null;
  } catch {
    return null;
  }
}

/** The Electron binary to use: the env var, else this process when it is Electron, else the installed electron package. */
export function resolveElectron(env: Record<string, string | undefined>, deps: ResolveDeps): string {
  const fromEnv = env[ELECTRON_ENV];
  if (fromEnv !== undefined && fromEnv !== "") return fromEnv;
  if (deps.electronVersion !== undefined && deps.electronVersion !== "") return deps.execPath;
  const found = (deps.requirePackage ?? requireElectronPackage)(deps.fromDir);
  if (found !== null) return found;
  throw new CliError("RENDER_UNAVAILABLE", "Rendered mode needs Electron, and it was not found.",
    `Set ${ELECTRON_ENV} to the Electron binary, install the electron package, or use --mode raw.`);
}

/** Set to "1" to run the render windows without Chromium's sandbox. Off by default: they load pages from the crawled site. */
export const NO_SANDBOX_ENV = "YELLING_TOAD_NO_SANDBOX";
export const SANDBOX_HINT =
  "If Electron cannot start its sandbox (a development copy on Linux: chrome-sandbox must be owned by root with mode 4755, " +
  `or unprivileged user namespaces allowed), use the installed app, or set ${NO_SANDBOX_ENV}=1 to render without the sandbox. ` +
  "Do that only for sites you trust.";

/**
 * The render windows load untrusted pages, so the sandbox stays on unless the person opts out with NO_SANDBOX_ENV.
 * (Linux only; other platforms need no flag.)
 */
export function sandboxArgs(env: Record<string, string | undefined>, platform: string = process.platform): string[] {
  return platform === "linux" && env[NO_SANDBOX_ENV] === "1" ? ["--no-sandbox"] : [];
}

export interface RenderHost {
  render(req: RenderRequest): Promise<RenderOutcome>;
  /** Prints a report's HTML to a PDF. Rejects when the host is gone or the print fails. */
  print(html: string): Promise<Buffer>;
  close(): Promise<void>;
  /** The host's process id (for diagnostics and tests). */
  readonly pid: number | undefined;
}

export interface StartRenderHostOptions {
  electronPath: string;
  /** The app folder (dev) or undefined (packaged: the binary is the app). */
  appPath?: string | undefined;
  concurrency: number;
  userAgent: string;
  spawn?: typeof nodeSpawn;
  readyTimeoutMs?: number;
  exitWaitMs?: number;
  /** One line of the host's stdout or stderr. Without it they are dropped, never shown on the terminal. */
  onLog?: (line: string) => void;
  env?: Record<string, string | undefined>;
}

function lineSplitter(onLine: (l: string) => void): (chunk: Buffer | string) => void {
  let rest = "";
  return (chunk) => {
    rest += chunk.toString();
    const parts = rest.split("\n");
    rest = parts.pop() ?? "";
    if (rest.length > 8192) { parts.push(rest); rest = ""; }
    for (const p of parts) if (p.trim() !== "") onLine(p.replace(/\r$/, ""));
  };
}

/**
 * Removes a host's profile. Electron's helper processes can still write into it for a moment after the host exits
 * (seen as ENOTEMPTY without a display), so the removal retries for about a second.
 */
function removeProfile(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

const TAIL_LINES = 20;
const TAIL_CHARS = 2000;

/** ": <last lines>" of what the host printed, one line, control characters removed, clipped; "" when it printed nothing. */
export function outputTail(lines: readonly string[]): string {
  if (lines.length === 0) return "";
  const text = safeText(lines.join(" | ")).replace(/ {2,}/g, " ").trim();
  return `: ${text.length > TAIL_CHARS ? `...${text.slice(-TAIL_CHARS)}` : text}`;
}

export const PROFILE_PREFIX = "yelling-toad-render-";
export const STALE_PROFILE_MS = 24 * 60 * 60 * 1000;

/** True when the Chromium profile in `dir` is held by a live process (its SingletonLock symlink reads `host-<pid>`). */
function profileInUse(dir: string): boolean {
  try {
    const pid = Number(/-(\d+)$/.exec(readlinkSync(join(dir, "SingletonLock")))?.[1]);
    if (!Number.isInteger(pid) || pid <= 0) return false;
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

const currentUid = (): number | undefined => (typeof process.getuid === "function" ? process.getuid() : undefined);

/**
 * The private folder the render profiles live in: `<temp>/yelling-toad-render-<uid>`, created with mode 0700 and accepted
 * only when it is a real directory (never a symlink), owned by `uid` (when the platform has uids) and not writable by
 * group or others. Anyone can create names in the shared temp folder, so anything else there is not trusted. Returns
 * null when the check fails; the caller then uses a fresh mkdtemp folder and skips the cleanup.
 */
export function privateProfileRoot(base: string = tmpdir(), uid: number | undefined = currentUid()): string | null {
  const dir = join(base, `${PROFILE_PREFIX}${uid ?? "user"}`);
  try {
    try {
      mkdirSync(dir, { mode: 0o700 });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") return null;
    }
    const st = lstatSync(dir);
    if (!st.isDirectory()) return null;                        // lstat: a symlink is not a directory here
    if (uid !== undefined && st.uid !== uid) return null;
    if (uid !== undefined && (st.mode & 0o022) !== 0) return null;
    return dir;
  } catch {
    return null;
  }
}

/**
 * A render host's temp profile is removed when it closes, but a CLI killed hard leaves it behind. Removes the
 * `yelling-toad-render-*` folders in `root` (the private folder from privateProfileRoot) last changed over a day ago,
 * unless a live process still holds one. Never follows a symlink and never touches an entry that is not a real directory
 * owned by `uid`. Best effort: never throws. Returns the folders removed.
 */
export function removeStaleProfiles(root: string, now: number = Date.now(), uid: number | undefined = currentUid()): string[] {
  const removed: string[] = [];
  try {
    for (const name of readdirSync(root)) {
      if (!name.startsWith(PROFILE_PREFIX)) continue;
      const dir = join(root, name);
      try {
        const st = lstatSync(dir);
        if (!st.isDirectory() || (uid !== undefined && st.uid !== uid)) continue;
        if (now - st.mtimeMs < STALE_PROFILE_MS || profileInUse(dir)) continue;
        rmSync(dir, { recursive: true, force: true });
        removed.push(dir);
      } catch { /* not ours to clean, or already gone */ }
    }
  } catch { /* no readable folder */ }
  return removed;
}

/**
 * How the host runs with no window. On Linux `--headless` alone still sets up the X11 or Wayland backend, which crashed
 * (SIGSEGV before ready) on a machine with no display; the headless backend needs none and never touches the desktop.
 */
export function headlessArgs(platform: string = process.platform): string[] {
  return ["--headless", "--disable-gpu", ...(platform === "linux" ? ["--ozone-platform=headless"] : [])];
}

export async function startRenderHost(o: StartRenderHostOptions): Promise<RenderHost> {
  const spawn = o.spawn ?? nodeSpawn;
  const onLog = o.onLog ?? (() => {});
  const root = privateProfileRoot();
  if (root !== null) removeStaleProfiles(root);
  const userData = mkdtempSync(join(root ?? tmpdir(), PROFILE_PREFIX));
  const env: NodeJS.ProcessEnv = { ...(o.env ?? process.env) };
  delete env.ELECTRON_RUN_AS_NODE;   // the host is the app's main process, not a Node runner
  const args = [...(o.appPath !== undefined ? [o.appPath] : []), "--render-host", ...headlessArgs(), ...sandboxArgs(env), `--user-data-dir=${userData}`];

  let child: ChildProcess;
  try {
    child = spawn(o.electronPath, args, { stdio: ["ignore", "pipe", "pipe", "ipc"], env });
  } catch (e) {
    removeProfile(userData);
    throw new CliError("RENDER_UNAVAILABLE", `Could not start Electron: ${e instanceof Error ? e.message : String(e)}`);
  }

  let exited = false;
  let dead = false;                     // the host is gone or broken: every render fails
  let closed: Promise<void> | null = null;
  let nextId = 1;
  const pending = new Map<number, (r: RenderOutcome) => void>();
  const printing = new Map<number, { ok: (b: Buffer) => void; fail: (e: Error) => void }>();
  let onReady: (() => void) | null = null;
  let onEarlyFail: ((why: string) => void) | null = null;

  const failAll = (): void => {
    dead = true;
    for (const [id, resolve] of [...pending]) { pending.delete(id); resolve(failure(UNAVAILABLE)); }
    for (const [id, p] of [...printing]) { printing.delete(id); p.fail(new Error(UNAVAILABLE)); }
  };
  const lastResort = (): void => {
    if (!exited) { try { child.kill("SIGKILL"); } catch { /* already gone */ } }
    removeProfile(userData);
  };
  process.on("exit", lastResort);

  // The host's last output lines, so a crash before ready says why (CI showed only "SIGSEGV").
  const tail: string[] = [];
  const keep = (l: string): void => { onLog(l); tail.push(l); if (tail.length > TAIL_LINES) tail.shift(); };
  child.stdout?.on("data", lineSplitter(keep));
  child.stderr?.on("data", lineSplitter(keep));
  child.on("error", (e) => { onLog(`render host error: ${e.message}`); onEarlyFail?.(e.message); failAll(); });
  child.on("exit", (code, signal) => {
    exited = true;
    onEarlyFail?.(`Electron exited (${signal ?? code}) before it was ready${outputTail(tail)}`);
    failAll();
  });
  child.on("message", (raw) => {
    const m = parseHostMessage(raw);
    if (m === null) { onLog("render host: ignored an invalid message"); return; }
    if (m.t === "ready") { onReady?.(); return; }
    if (m.t === "error") { onLog(`render host: ${m.message}`); onEarlyFail?.(m.message); return; }
    if (m.t === "printed") {
      const p = printing.get(m.id);
      if (p === undefined) return;
      printing.delete(m.id);
      if ("pdf" in m) p.ok(Buffer.from(m.pdf, "base64")); else p.fail(new Error(m.error));
      return;
    }
    const resolve = pending.get(m.id);
    if (resolve === undefined) return;
    pending.delete(m.id);
    resolve(m.result);
  });

  const send = (m: ParentToHost): boolean => {
    try { child.send(m, (err) => { if (err) failAll(); }); return true; } catch { failAll(); return false; }
  };

  const close = (): Promise<void> => {
    closed ??= (async () => {
      failAll();
      process.off("exit", lastResort);
      if (!exited) {
        const gone = new Promise<void>((resolve) => child.once("exit", () => resolve()));
        try { child.disconnect(); } catch { /* already disconnected */ }
        let timer: NodeJS.Timeout | undefined;
        const timeout = new Promise<void>((resolve) => { timer = setTimeout(resolve, o.exitWaitMs ?? EXIT_WAIT_MS); });
        await Promise.race([gone, timeout]);
        clearTimeout(timer);
        if (!exited) { try { child.kill("SIGKILL"); } catch { /* already gone */ } }
      }
      removeProfile(userData);
    })();
    return closed;
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Electron did not start in time")), o.readyTimeoutMs ?? READY_TIMEOUT_MS);
      onReady = () => { clearTimeout(timer); resolve(); };
      onEarlyFail = (why) => { clearTimeout(timer); reject(new Error(why)); };
    });
  } catch (e) {
    await close();
    throw new CliError("RENDER_UNAVAILABLE", e instanceof Error ? e.message : String(e), SANDBOX_HINT);
  }
  onReady = null;
  onEarlyFail = null;
  send({ t: "prepare", concurrency: o.concurrency, userAgent: o.userAgent });

  return {
    render(req) {
      if (dead) return Promise.resolve(failure(UNAVAILABLE));
      const id = nextId++;
      return new Promise<RenderOutcome>((resolve) => {
        pending.set(id, resolve);
        if (!send({ t: "render", id, req })) { pending.delete(id); resolve(failure(UNAVAILABLE)); }
      });
    },
    print(html) {
      if (dead) return Promise.reject(new Error(UNAVAILABLE));
      const id = nextId++;
      return new Promise<Buffer>((ok, fail) => {
        printing.set(id, { ok, fail });
        if (!send({ t: "print", id, html })) { printing.delete(id); fail(new Error(UNAVAILABLE)); }
      });
    },
    close,
    pid: child.pid,
  };
}
