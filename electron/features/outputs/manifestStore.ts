// Reads and writes a crawl's manifest.json inside its outputs folder. Never imports electron.
import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { emptyManifest, healManifest, type OutputManifest } from "../../../shared/crawl/outputManifest";
import { writeFileAtomic } from "../crawl/csvWrite";

export const MANIFEST_FILE = "manifest.json";

/** Missing or unreadable gives an empty manifest. */
export function readManifest(dir: string, crawlId: string): OutputManifest {
  try {
    return healManifest(JSON.parse(readFileSync(join(dir, MANIFEST_FILE), "utf8")), crawlId);
  } catch {
    return emptyManifest(crawlId);
  }
}

export async function writeManifest(dir: string, m: OutputManifest): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const text = `${JSON.stringify(m, null, 2)}\n`;
  await writeFileAtomic(join(dir, MANIFEST_FILE), async (sink) => { await sink(text); return text.length; });
}
