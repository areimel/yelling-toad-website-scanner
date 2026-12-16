import { EventEmitter } from "node:events";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CliError } from "../../cli/errors";
import { PROFILE_PREFIX, STALE_PROFILE_MS, headlessArgs, outputTail, privateProfileRoot, removeStaleProfiles, resolveElectron, sandboxArgs, startRenderHost, type StartRenderHostOptions } from "../../cli/renderClient";

class FakeChild extends EventEmitter {
  stdout = new EventEmitter();
  stderr = new EventEmitter();
  sent: unknown[] = [];
  killed: string[] = [];
  disconnects = 0;
  autoExitOnDisconnect = true;
  send = (m: unknown, cb?: (e: Error | null) => void): boolean => { this.sent.push(m); cb?.(null); return true; };
  disconnect = (): void => { this.disconnects++; if (this.autoExitOnDisconnect) queueMicrotask(() => this.emit("exit", 0, null)); };
  kill = (sig: string): boolean => { this.killed.push(sig); queueMicrotask(() => this.emit("exit", null, sig)); return true; };
  host(m: unknown): void { this.emit("message", m); }
}

const outcome = (html: string) => ({ ok: true, finalUrl: "http://a/", status: 200, html, truncated: false, error: null });
const req = (url: string) => ({ t: "render" as const, reqId: 0, url, timeoutMs: 1000, settleMs: 0 });
const tick = () => new Promise((r) => setTimeout(r, 0));

function setup(extra: Partial<StartRenderHostOptions> = {}) {
  const child = new FakeChild();
  let args: string[] = [];
  let opts: { env?: NodeJS.ProcessEnv } = {};
  const spawn = ((_bin: string, a: string[], o: { env?: NodeJS.ProcessEnv }) => { args = a; opts = o; return child; }) as unknown as StartRenderHostOptions["spawn"];
  const logs: string[] = [];
  const started = startRenderHost({ electronPath: "/e/electron", appPath: "/app", concurrency: 2, userAgent: "ua", spawn, onLog: (l) => logs.push(l), env: { ELECTRON_RUN_AS_NODE: "1", KEEP: "1" }, ...extra });
  return { child, started, logs, get args() { return args; }, get opts() { return opts; } };
}

afterEach(() => vi.useRealTimers());

describe("headlessArgs", () => {
  it("uses the headless display backend on Linux only", () => {
    expect(headlessArgs("linux")).toEqual(["--headless", "--disable-gpu", "--ozone-platform=headless"]);
    expect(headlessArgs("darwin")).toEqual(["--headless", "--disable-gpu"]);
    expect(headlessArgs("win32")).toEqual(["--headless", "--disable-gpu"]);
  });
});

describe("startRenderHost", () => {
  it("spawns with the host flags, a fresh user data dir and no ELECTRON_RUN_AS_NODE", async () => {
    const s = setup();
    s.child.host({ t: "ready" });
    const host = await s.started;
    expect(s.args.slice(0, 4)).toEqual(["/app", "--render-host", "--headless", "--disable-gpu"]);
    const ud = s.args.find((a) => a.startsWith("--user-data-dir="))?.slice("--user-data-dir=".length) ?? "";
    expect(existsSync(ud)).toBe(true);
    expect(s.opts.env?.ELECTRON_RUN_AS_NODE).toBeUndefined();
    expect(s.opts.env?.KEEP).toBe("1");
    await host.close();
    expect(existsSync(ud)).toBe(false);
  });

  it("puts the host's last output in the error when it dies before ready", async () => {
    const s = setup();
    const failed = s.started.catch((e: unknown) => e);
    s.child.stderr.emit("data", Buffer.from("[1:ERROR] gpu init failed\n\u001b[31mboom\n"));
    s.child.emit("exit", null, "SIGSEGV");
    const e = await failed;
    expect(e).toBeInstanceOf(CliError);
    expect((e as CliError).message).toBe("Electron exited (SIGSEGV) before it was ready: [1:ERROR] gpu init failed | [31mboom");
  });

  it("omits the app path when packaged", async () => {
    const s = setup({ appPath: undefined });
    s.child.host({ t: "ready" });
    const host = await s.started;
    expect(s.args[0]).toBe("--render-host");
    await host.close();
  });

  it("sends prepare only after ready", async () => {
    const s = setup();
    await tick();
    expect(s.child.sent).toEqual([]);
    s.child.host({ t: "ready" });
    const host = await s.started;
    expect(s.child.sent).toEqual([{ t: "prepare", concurrency: 2, userAgent: "ua" }]);
    await host.close();
  });

  it("rejects and kills the host when ready does not come", async () => {
    vi.useFakeTimers();
    const s = setup({ readyTimeoutMs: 50 });
    const failed = s.started.catch((e: unknown) => e);
    s.child.autoExitOnDisconnect = false;
    await vi.advanceTimersByTimeAsync(60);
    await vi.advanceTimersByTimeAsync(3100);
    const e = await failed;
    expect(e).toBeInstanceOf(CliError);
    expect((e as CliError).code).toBe("RENDER_UNAVAILABLE");
    expect(s.child.killed).toEqual(["SIGKILL"]);
  });

  it("rejects when the host exits before ready", async () => {
    const s = setup();
    s.child.emit("exit", 1, null);
    await expect(s.started).rejects.toBeInstanceOf(CliError);
  });

  it("matches replies to renders by id, out of order", async () => {
    const s = setup();
    s.child.host({ t: "ready" });
    const host = await s.started;
    const a = host.render(req("http://a/1"));
    const b = host.render(req("http://a/2"));
    const sent = s.child.sent.slice(1) as { id: number; req: { url: string } }[];
    expect(sent.map((m) => m.req.url)).toEqual(["http://a/1", "http://a/2"]);
    s.child.host({ t: "rendered", id: sent[1].id, result: outcome("two") });
    s.child.host({ t: "rendered", id: sent[0].id, result: outcome("one") });
    expect((await a).html).toBe("one");
    expect((await b).html).toBe("two");
    await host.close();
  });

  it("ignores invalid and unknown messages", async () => {
    const s = setup();
    s.child.host({ t: "ready" });
    const host = await s.started;
    const p = host.render(req("http://a/"));
    const id = (s.child.sent[1] as { id: number }).id;
    s.child.host({ t: "rendered", id: id, result: { ok: "maybe" } });
    s.child.host({ t: "rendered", id: 999, result: outcome("stray") });
    s.child.host("garbage");
    s.child.host({ t: "rendered", id, result: outcome("good") });
    expect((await p).html).toBe("good");
    expect(s.logs.some((l) => l.includes("invalid"))).toBe(true);
    await host.close();
  });

  it("fails pending and later renders when the host exits, without rejecting", async () => {
    const s = setup();
    s.child.host({ t: "ready" });
    const host = await s.started;
    const p = host.render(req("http://a/"));
    s.child.emit("exit", 1, null);
    expect(await p).toMatchObject({ ok: false, html: null, error: "Rendering is not available" });
    expect(await host.render(req("http://a/2"))).toMatchObject({ ok: false, error: "Rendering is not available" });
    await host.close();
  });

  it("close is idempotent, disconnects once and kills a host that will not leave", async () => {
    vi.useFakeTimers();
    const s = setup({ exitWaitMs: 100 });
    s.child.host({ t: "ready" });
    const host = await s.started;
    s.child.autoExitOnDisconnect = false;
    const p = host.render(req("http://a/"));
    const c1 = host.close();
    const c2 = host.close();
    expect(c1).toBe(c2);
    await vi.advanceTimersByTimeAsync(150);
    await c1;
    expect(s.child.disconnects).toBe(1);
    expect(s.child.killed).toEqual(["SIGKILL"]);
    expect((await p).ok).toBe(false);
    await host.close();
    expect(s.child.disconnects).toBe(1);
  });

  it("forwards host output lines to onLog", async () => {
    const s = setup();
    s.child.stderr.emit("data", Buffer.from("one\ntw"));
    s.child.stderr.emit("data", Buffer.from("o\n"));
    s.child.host({ t: "ready" });
    const host = await s.started;
    expect(s.logs).toEqual(["one", "two"]);
    await host.close();
  });
});

describe("resolveElectron", () => {
  const base = { execPath: "/run/app", fromDir: "/x" };
  it("prefers the env var, then the running Electron, then the package", () => {
    expect(resolveElectron({ YELLING_TOAD_ELECTRON: "/env/e" }, { ...base, electronVersion: "45" })).toBe("/env/e");
    expect(resolveElectron({}, { ...base, electronVersion: "45" })).toBe("/run/app");
    expect(resolveElectron({}, { ...base, requirePackage: () => "/pkg/e" })).toBe("/pkg/e");
  });
  it("throws RENDER_UNAVAILABLE when nothing is found", () => {
    try { resolveElectron({}, { ...base, requirePackage: () => null }); expect.unreachable(); } catch (e) {
      expect((e as CliError).code).toBe("RENDER_UNAVAILABLE");
    }
  });
});

describe("outputTail", () => {
  it("is empty without output, else one clipped line", () => {
    expect(outputTail([])).toBe("");
    expect(outputTail(["a\tb", "c"])).toBe(": a b | c");
    const long = outputTail(["x".repeat(5000)]);
    expect(long.length).toBeLessThan(2010);
    expect(long.startsWith(": ...")).toBe(true);
  });
});

describe("sandboxArgs", () => {
  it("keeps the sandbox unless the person opts out, and only on Linux", () => {
    expect(sandboxArgs({}, "linux")).toEqual([]);
    expect(sandboxArgs({ YELLING_TOAD_NO_SANDBOX: "0" }, "linux")).toEqual([]);
    expect(sandboxArgs({ YELLING_TOAD_NO_SANDBOX: "1" }, "linux")).toEqual(["--no-sandbox"]);
    expect(sandboxArgs({ YELLING_TOAD_NO_SANDBOX: "1" }, "darwin")).toEqual([]);
  });
});

describe("removeStaleProfiles", () => {
  const aged = (root: string, name: string, ageMs: number): string => {
    const dir = join(root, name);
    mkdirSync(dir);
    const t = (Date.now() - ageMs) / 1000;
    utimesSync(dir, t, t);
    return dir;
  };
  it("removes old render profiles only: not new ones, not live ones, not other folders", () => {
    const root = mkdtempSync(join(tmpdir(), "yt-profiles-"));
    const old = aged(root, `${PROFILE_PREFIX}old`, STALE_PROFILE_MS + 60_000);
    const fresh = aged(root, `${PROFILE_PREFIX}fresh`, 1000);
    const other = aged(root, "something-else", STALE_PROFILE_MS * 3);
    const live = aged(root, `${PROFILE_PREFIX}live`, STALE_PROFILE_MS * 3);
    symlinkSync(`host-${process.pid}`, join(live, "SingletonLock"));
    expect(removeStaleProfiles(root)).toEqual([old]);
    expect(existsSync(old)).toBe(false);
    for (const d of [fresh, other, live]) expect(existsSync(d)).toBe(true);
  });
  it("never throws, even for a missing folder", () => {
    expect(removeStaleProfiles(join(tmpdir(), "yt-no-such-folder-xyz"))).toEqual([]);
  });
  it("never follows a symlink that has the prefix: neither it nor its target is removed", () => {
    const root = mkdtempSync(join(tmpdir(), "yt-profiles-"));
    const target = mkdtempSync(join(tmpdir(), "yt-target-"));
    writeFileSync(join(target, "precious.txt"), "keep");
    const t = (Date.now() - STALE_PROFILE_MS * 3) / 1000;
    utimesSync(target, t, t);
    const link = join(root, `${PROFILE_PREFIX}link`);
    symlinkSync(target, link);
    expect(removeStaleProfiles(root)).toEqual([]);
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(existsSync(join(target, "precious.txt"))).toBe(true);
  });
  it("skips a plain file with the prefix", () => {
    const root = mkdtempSync(join(tmpdir(), "yt-profiles-"));
    writeFileSync(join(root, `${PROFILE_PREFIX}file`), "x");
    expect(removeStaleProfiles(root)).toEqual([]);
    expect(existsSync(join(root, `${PROFILE_PREFIX}file`))).toBe(true);
  });
  it("skips a folder owned by someone else (the uid check is injected)", () => {
    const root = mkdtempSync(join(tmpdir(), "yt-profiles-"));
    const old = aged(root, `${PROFILE_PREFIX}theirs`, STALE_PROFILE_MS * 3);
    const mine = lstatSync(old).uid;
    expect(removeStaleProfiles(root, Date.now(), mine + 1)).toEqual([]);
    expect(existsSync(old)).toBe(true);
    expect(removeStaleProfiles(root, Date.now(), mine)).toEqual([old]);
  });
});

describe("privateProfileRoot", () => {
  const uid = typeof process.getuid === "function" ? process.getuid() : undefined;
  it("creates a 0700 folder named for the user and accepts it again", () => {
    const base = mkdtempSync(join(tmpdir(), "yt-base-"));
    const dir = privateProfileRoot(base, uid);
    expect(dir).toBe(join(base, `${PROFILE_PREFIX}${uid ?? "user"}`));
    if (uid !== undefined) expect(lstatSync(dir as string).mode & 0o077).toBe(0);
    expect(privateProfileRoot(base, uid)).toBe(dir);
  });
  it.skipIf(uid === undefined)("refuses a symlink, a foreign owner and a group- or world-writable folder", () => {
    const base = mkdtempSync(join(tmpdir(), "yt-base-"));
    const name = `${PROFILE_PREFIX}${uid}`;
    const elsewhere = mkdtempSync(join(tmpdir(), "yt-elsewhere-"));
    symlinkSync(elsewhere, join(base, name));
    expect(privateProfileRoot(base, uid)).toBeNull();

    const base2 = mkdtempSync(join(tmpdir(), "yt-base-"));
    expect(privateProfileRoot(base2, uid)).not.toBeNull();
    expect(privateProfileRoot(base2, (uid as number) + 1)).toBeNull();     // a folder named for another user does not exist; theirs would be refused
    const dir = join(base2, name);
    chmodSync(dir, 0o777);
    expect(privateProfileRoot(base2, uid)).toBeNull();
    chmodSync(dir, 0o700);
    expect(privateProfileRoot(base2, uid)).toBe(dir);
  });
  it.skipIf(uid === undefined)("refuses a folder whose owner is not the expected uid", () => {
    const base = mkdtempSync(join(tmpdir(), "yt-base-"));
    mkdirSync(join(base, `${PROFILE_PREFIX}${(uid as number) + 1}`), { mode: 0o700 });   // ours, but the check wants another uid
    expect(privateProfileRoot(base, (uid as number) + 1)).toBeNull();
  });
});
