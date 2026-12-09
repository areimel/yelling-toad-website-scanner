// Test helper: a CliIo with captured stdout and stderr and a temp data folder.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CliIo } from "../../cli/context";

export interface Capture { text: string; write(chunk: string): boolean; isTTY?: boolean; columns?: number }

export function capture(isTTY = false): Capture {
  const c: Capture = { text: "", isTTY, write(chunk) { c.text += chunk; return true; } };
  return c;
}

export function tempDir(prefix = "cli-"): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

/** A CliIo whose streams are captures. `answers` are returned by prompt() in order. */
export function testIo(o: { tty?: boolean; env?: Record<string, string>; answers?: string[]; now?: number } = {}) {
  const stdout = capture(o.tty);
  const stderr = capture(o.tty);
  const answers = [...(o.answers ?? [])];
  const io: CliIo = {
    stdout, stderr, stdin: { isTTY: o.tty },
    prompt: async () => answers.shift() ?? "",
    env: o.env ?? {}, platform: "linux", home: "/home/test", cwd: tmpdir(),
    ...(o.now !== undefined ? { now: () => o.now as number } : {}),
  };
  return { io, stdout, stderr };
}
