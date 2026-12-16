import { expect, test } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { startFixtureSite } from "../scripts/lib/fixtureSite.mjs";

const ROOT = resolve(__dirname, "..");
const CLI = join(ROOT, "dist-electron", "cli.js");

interface Result { code: number | null; stdout: string; stderr: string }
function cli(args: string[], env: Record<string, string> = {}): Promise<Result> {
  return new Promise((done) => {
    const child = spawn("node", [CLI, ...args], { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => { stdout += d.toString(); });
    child.stderr.on("data", (d: Buffer) => { stderr += d.toString(); });
    child.on("close", (code) => done({ code, stdout, stderr }));
  });
}

/** The JSON `rows` prints for a search of the latest crawl in this data folder. */
async function found(dir: string, search: string): Promise<string> {
  const r = await cli(["rows", "latest", "--view", "internal", "--search", search, "--data-dir", dir]);
  expect(r.code, r.stderr).toBe(0);
  return r.stdout;
}

// The built CLI, run by plain Node, renders through Electron started as a hidden render host (no window, no display).
test("cli crawl --mode rendered finds the script-built link and --mode raw does not", async () => {
  test.setTimeout(120_000);
  const site = await startFixtureSite({ slowMs: 50 });
  const dir = mkdtempSync(join(tmpdir(), "yt-cli-e2e-"));
  // The fixture site is ours. Electron's own logging is on so a host that dies before it is ready says why.
  const env = { YELLING_TOAD_NO_SANDBOX: "1", ELECTRON_ENABLE_LOGGING: "1" };
  try {
    const url = `${site.url}/js-page`;
    const rendered = await cli(["crawl", url, "--mode", "rendered", "--render-wait", "800", "--max-depth", "1", "--data-dir", dir, "--verbose"], env);
    if (rendered.code !== 0) {
      // DIAGNOSTIC (temporary): does a second start of the host work on this machine?
      const dirB = mkdtempSync(join(tmpdir(), "yt-cli-e2e-"));
      const again = await cli(["crawl", url, "--mode", "rendered", "--render-wait", "800", "--max-depth", "1", "--data-dir", dirB, "--verbose"], env);
      rmSync(dirB, { recursive: true, force: true });
      rendered.stderr += `\n--- second try: exit ${again.code}\n${again.stderr.slice(-3000)}`;
    }
    expect(rendered.code, rendered.stderr.slice(-8000)).toBe(0);
    expect(rendered.stdout.trim().split("\n").at(-1)).toContain('"status":"done"');
    expect(await found(dir, "js-only")).toContain("/js-only");

    const dir2 = mkdtempSync(join(tmpdir(), "yt-cli-e2e-"));
    try {
      const raw = await cli(["crawl", url, "--mode", "raw", "--max-depth", "1", "--data-dir", dir2]);
      expect(raw.code, raw.stderr).toBe(0);
      expect(await found(dir2, "js-only")).not.toContain("/js-only");
    } finally { rmSync(dir2, { recursive: true, force: true }); }
  } finally {
    await site.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
