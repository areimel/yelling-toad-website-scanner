// `config [config flags]`: the crawl settings a `crawl` with the same flags would use, and where each came from
// (flag, the app's settings.json, or the default). Read only.
import { join } from "node:path";
import { CRAWL_SETTING_KEYS } from "../../shared/crawl/crawlSettings";
import type { ParsedCommand } from "../args";
import type { Context } from "../context";
import { FLAG_OF_SETTING, clampWarnings, effectiveCrawlSettings } from "../crawlSettingsFlags";
import { safeText } from "../output/safeText";
import { renderTable } from "../output/table";
import { SETTINGS_FILE, readCrawlSettings } from "../settingsFile";

/**
 * JSON: `{ dataDir, settingsFile: {path, source: "file"|"defaults", warning?}, settings: [{key, flag, value, source}],
 * config }` where `config` is the CrawlConfig a crawl would start with.
 */
export async function config(ctx: Context, args: ParsedCommand<"config">): Promise<number> {
  const read = readCrawlSettings(ctx.dataDir);
  if (read.warning) ctx.out.warn(safeText(read.warning));
  for (const w of clampWarnings(args.flags, args.given)) ctx.out.warn(w);
  const eff = effectiveCrawlSettings(read, args.flags, args.given);
  const settings = CRAWL_SETTING_KEYS.map((key) => ({ key, flag: `--${FLAG_OF_SETTING[key]}`, value: eff.settings[key], source: eff.sources[key] }));
  const json = {
    dataDir: ctx.dataDir,
    settingsFile: { path: join(ctx.dataDir, SETTINGS_FILE), source: read.source, ...(read.warning ? { warning: read.warning } : {}) },
    settings,
    config: eff.config,
  };
  ctx.out.result(json, () => {
    const a = ctx.out.ansi;
    const table = renderTable(
      ["Setting", "Value", "Source", "Flag"],
      settings.map((s) => [s.key, String(s.value), s.source, s.flag]),
      // Source is dim when it is the default; the flag column is always dim. Colour is added after cleaning.
      { ansi: a, maxWidth: ctx.io.stdout.columns, style: (row, col, text) => (col === 3 || (col === 2 && settings[row]!.source === "default") ? a.dim(text) : text) },
    );
    const from = read.source === "file" ? json.settingsFile.path : read.warning ? `defaults (${SETTINGS_FILE} could not be read)` : "defaults (no settings file)";
    return `${table}\n\n${a.dim(`Settings: ${from}`)}`;
  });
  return 0;
}
