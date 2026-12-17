// Where the CLI reads and writes: the same data folder as the app unless told otherwise. resolveDataDir is pure.
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { brand } from "../shared/brand";
import { crawlFileName, outputsDirFor } from "../electron/features/crawl/crawlFilesCore";

export const DATA_DIR_ENV = "YELLING_TOAD_DATA_DIR";

export interface DataDirInput {
  flag?: string;                 // --data-dir
  env?: string;                  // YELLING_TOAD_DATA_DIR
  platform: NodeJS.Platform;
  home: string;                  // os.homedir()
  xdgConfigHome?: string;        // $XDG_CONFIG_HOME
  appData?: string;              // %APPDATA%
  cwd?: string;                  // relative --data-dir and env values resolve against it (default process.cwd())
}

const set = (s: string | undefined): s is string => s !== undefined && s.trim() !== "";

/**
 * `--data-dir` > YELLING_TOAD_DATA_DIR > Electron's default userData for the product name: linux
 * `$XDG_CONFIG_HOME` (when absolute) or `~/.config`, darwin `~/Library/Application Support`, win32 `%APPDATA%`
 * (else `~/AppData/Roaming`). Other platforms use the linux rule, as Electron does.
 */
export function resolveDataDir(o: DataDirInput): string {
  const cwd = o.cwd ?? process.cwd();
  if (set(o.flag)) return resolve(cwd, o.flag);
  if (set(o.env)) return resolve(cwd, o.env);
  if (o.platform === "darwin") return join(o.home, "Library", "Application Support", brand.name);
  if (o.platform === "win32") return join(set(o.appData) ? o.appData : join(o.home, "AppData", "Roaming"), brand.name);
  const config = set(o.xdgConfigHome) && o.xdgConfigHome.startsWith("/") ? o.xdgConfigHome : join(o.home, ".config");
  return join(config, brand.name);
}

/** `<dataDir>/crawls`, created (owner only) on demand, as electron/features/crawl/crawlFiles.ts does for the app. */
export function crawlsDirOf(dataDir: string): string {
  const dir = join(dataDir, "crawls");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

/**
 * The crawl file of `id`; throws "Invalid crawl id" unless the id is 16 lowercase hex characters. Creates nothing,
 * so read commands leave a fresh data folder alone (a missing file reads as MISSING_MESSAGE); a command that creates
 * a crawl calls crawlsDirOf first.
 */
export function crawlPathOf(dataDir: string, id: string): string {
  return join(dataDir, "crawls", crawlFileName(id));
}

/** `<dataDir>/outputs/<id>`: where the crawl's sitemaps and report live. Creates nothing; throws on an invalid id. */
export const outputsDirOf = (dataDir: string, id: string): string => outputsDirFor(dataDir, id);
