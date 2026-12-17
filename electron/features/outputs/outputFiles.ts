// Small file helpers for a crawl's outputs folder. No electron.
import { randomBytes } from "node:crypto";
import { readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** Writes to `<target>.<hex>.tmp`, then renames it over `target`; a failure removes the temp file and rethrows. */
export async function writeBinaryAtomic(target: string, data: Uint8Array): Promise<void> {
  const temp = `${target}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    await writeFile(temp, data, { flag: "wx", mode: 0o600 });
    await rename(temp, target);
  } catch (e) {
    await rm(temp, { force: true }).catch(() => undefined);
    throw e;
  }
}

/** Removes temp files a killed build left behind. */
export async function sweepTempFiles(dir: string): Promise<void> {
  for (const name of await readdir(dir).catch(() => [] as string[])) if (name.endsWith(".tmp")) await rm(join(dir, name), { force: true }).catch(() => undefined);
}
