import { expect, test } from "@playwright/test";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { startRenderHost } from "../cli/renderClient";
import { startFixtureSite } from "../scripts/lib/fixtureSite.mjs";

const ROOT = resolve(__dirname, "..");
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };

// The real render host: Electron started from plain Node, no display needed, rendering through the app's pool.
test("the render host renders a script-built page, survives a hostile one and leaves nothing behind", async () => {
  test.setTimeout(90_000);
  const site = await startFixtureSite({ slowMs: 50 });
  const logs: string[] = [];
  let userData = "";
  const spy = ((cmd: string, args: string[], o: never) => {
    userData = args.find((a) => a.startsWith("--user-data-dir="))?.slice(16) ?? "";
    return spawn(cmd, args, o);
  }) as typeof spawn;
  const host = await startRenderHost({
    electronPath: require("electron") as string, spawn: spy,
    appPath: ROOT, concurrency: 2, userAgent: "YellingToadTest/1.0", onLog: (l) => logs.push(l),
    // The development Electron has no usable sandbox here; the fixture site is ours (e2e/app.ts does the same for the app).
    env: { ...process.env, YELLING_TOAD_NO_SANDBOX: "1" },
  });
  try {
    expect(host.pid).toBeGreaterThan(0);
    const js = await host.render({ t: "render", reqId: 0, url: `${site.url}/js-page`, timeoutMs: 15_000, settleMs: 800 });
    expect(js.ok, js.error ?? "").toBe(true);
    expect(js.status).toBe(200);
    expect(js.html).toContain("/js-only");

    const hostile = await host.render({ t: "render", reqId: 0, url: `${site.url}/hostile`, timeoutMs: 15_000, settleMs: 500 });
    expect(hostile.ok, hostile.error ?? "").toBe(true);

    const refused = await host.render({ t: "render", reqId: 0, url: "file:///etc/hostname", timeoutMs: 5_000, settleMs: 0 });
    expect(refused.ok).toBe(false);
  } finally {
    const pid = host.pid as number;
    await host.close();
    expect(alive(pid)).toBe(false);
    await host.close();   // idempotent
    await site.close();
  }
  expect(userData).not.toBe("");
  expect(existsSync(userData)).toBe(false);
  expect(logs.join("\n")).not.toContain("Uncaught");
});
