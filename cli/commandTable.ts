// The one table of the CLI's commands and flags. It drives argument parsing (args.ts), the help text
// (commands/help.ts), the `schema` command, and the typed shape every command receives (ParsedCommand<N>).
// To add a flag: add it here (reuse a shared flag const when another command has the same flag), then read it in the
// command as `args.flags["<name>"]`; the typecheck knows its type from this table.
import { BIN } from "./bin";
import { CRAWL_MODES } from "../shared/crawl/status";
import { COLUMNS, type ColumnId } from "../shared/crawl/columns";
import { SEVERITY_IDS, SORT_DIRS } from "../shared/crawl/types";
import { FILTER_IDS, VIEW_IDS } from "../shared/crawl/views";
import { CRAWL_LIMITS, CRAWL_USER_AGENT_MAX, type CrawlSettings } from "../shared/crawl/crawlSettings";

export type FlagType = "string" | "number" | "boolean";

/**
 * One flag. `name` is the long name without `--` and the key in `args.flags`. Booleans default to false and take no
 * value. Numbers must be whole numbers (args.ts); `min`/`max` reject values out of range with USAGE (config flags
 * have none: healCrawlSettingsPatch clamps them like the app does, and crawlSettingsFlags.ts warns). `choices` restricts a string. `default` is
 * applied by args.ts when the flag is absent; absent with no default reads as undefined.
 * `setting` maps a config flag to its CrawlSettings key: a number or string flag sets the key to its value; a
 * boolean flag, when given, sets the key to `settingValue`.
 */
export interface FlagDef {
  readonly name: string;
  readonly type: FlagType;
  readonly description: string;
  readonly short?: string;
  readonly valueName?: string;                // shown in help: --delay <ms>
  readonly choices?: readonly string[];
  readonly default?: string | number | boolean;
  readonly min?: number;
  readonly max?: number;
  readonly setting?: keyof CrawlSettings;
  readonly settingValue?: boolean;
}

/** A positional argument, in order. An optional one may only follow required ones. */
export interface PositionalDef {
  readonly name: string;
  readonly description: string;
  readonly required: boolean;
}

export interface CommandDef {
  readonly summary: string;
  readonly description?: string;
  readonly positionals: readonly PositionalDef[];
  readonly flags: readonly FlagDef[];
  readonly examples: readonly string[];
  /** Writes to the data folder (crawl records, crawl files): refused while the app holds app.lock. */
  readonly writes: boolean;
}

// ---- Flags shared by several commands ---------------------------------------------------------------------------

const ID = { name: "id", required: true, description: "A crawl id, a unique prefix of at least 4 characters, or `latest`." } as const;

const VIEW = { name: "view", type: "string", valueName: "id", choices: VIEW_IDS, default: "internal", description: "The view (tab) to read." } as const;
const FILTER = { name: "filter", type: "string", valueName: "id", choices: FILTER_IDS, default: "all", description: "A filter of the view: a predicate or an issue id (see `schema`)." } as const;
const SEARCH = { name: "search", type: "string", valueName: "text", description: "Only rows whose text or address columns contain this (at most 200 characters)." } as const;
const SORT = { name: "sort", type: "string", valueName: "column", choices: Object.keys(COLUMNS) as ColumnId[], description: "A column of the view to sort by; default: the view's default sort." } as const;
const DIR = { name: "dir", type: "string", choices: SORT_DIRS, description: "Sort direction; default: the view's default." } as const;
const FORMAT = { name: "format", type: "string", choices: ["csv", "json", "jsonl"], default: "csv", description: "File format of the export." } as const;
const FAIL_ON = { name: "fail-on", type: "string", choices: SEVERITY_IDS, description: "Exit with code 6 when the crawl finds an issue of this severity or worse." } as const;

/** "1..20 ms" from the app's own limits (the heal clamps to them), so help and `schema` never drift from the clamp. */
const range = (key: keyof typeof CRAWL_LIMITS, unit = ""): string => `${CRAWL_LIMITS[key].min}..${CRAWL_LIMITS[key].max}${unit}`;

/** The output choices as flags: `crawl` and `config` take them with the other settings, `outputs --make` takes them alone. */
export const OUTPUT_FLAGS = [
  { name: "report-md", type: "boolean", setting: "outputReportMd", settingValue: true, description: "When the crawl ends, write a Markdown report." },
  { name: "report-pdf", type: "boolean", setting: "outputReportPdf", settingValue: true, description: "When the crawl ends, write a PDF report (needs Electron)." },
  { name: "sitemap", type: "boolean", setting: "outputSitemap", settingValue: true, description: "When the crawl ends, write a sitemap." },
  { name: "sitemap-formats", type: "string", valueName: "list", setting: "outputSitemapFormats", description: "Sitemap formats, comma separated: xml, md, csv, json (default xml, md)." },
  { name: "sitemap-all", type: "boolean", setting: "outputSitemapAll", settingValue: true, description: "Also list non-indexable pages in the Markdown, CSV and JSON sitemaps." },
] as const satisfies readonly FlagDef[];

/** The crawl settings as flags. `crawl` and `config` take them; `resume` refuses them (the crawl file's config wins). */
export const CONFIG_FLAGS = [
  { name: "concurrency", type: "number", valueName: "n", setting: "crawlConcurrency", description: `Requests in flight at once (${range("crawlConcurrency")}).` },
  { name: "delay", type: "number", valueName: "ms", setting: "crawlDelayMs", description: `Delay between requests to one host (${range("crawlDelayMs", " ms")}).` },
  { name: "max-urls", type: "number", valueName: "n", setting: "crawlMaxUrls", description: `Stop after this many internal URLs (${range("crawlMaxUrls")}; 0 = no limit).` },
  { name: "max-depth", type: "number", valueName: "n", setting: "crawlMaxDepth", description: `Follow links this many clicks from the start (${range("crawlMaxDepth")}; 0 = no limit).` },
  { name: "timeout", type: "number", valueName: "ms", setting: "crawlTimeoutMs", description: `Per-request timeout (${range("crawlTimeoutMs", " ms")}).` },
  { name: "render-wait", type: "number", valueName: "ms", setting: "crawlRenderWaitMs", description: `Rendered mode: wait after load (${range("crawlRenderWaitMs", " ms")}).` },
  { name: "user-agent", type: "string", valueName: "text", setting: "crawlUserAgent", description: `The User-Agent header (at most ${CRAWL_USER_AGENT_MAX} characters).` },
  { name: "pdfs", type: "boolean", setting: "crawlPdfs", settingValue: true, description: "Also fetch PDF files." },
  { name: "images", type: "boolean", setting: "crawlImages", settingValue: true, description: "Also fetch images." },
  { name: "css", type: "boolean", setting: "crawlCss", settingValue: true, description: "Also fetch CSS files." },
  { name: "js", type: "boolean", setting: "crawlJs", settingValue: true, description: "Also fetch JavaScript files." },
  { name: "videos", type: "boolean", setting: "crawlVideos", settingValue: true, description: "Also fetch video files." },
  { name: "fonts", type: "boolean", setting: "crawlFonts", settingValue: true, description: "Also fetch font files." },
  { name: "extensions", type: "string", valueName: "list", setting: "crawlExtensions", description: "Also fetch files with these extensions, comma separated (zip,docx)." },
  ...OUTPUT_FLAGS,
  { name: "no-robots", type: "boolean", setting: "crawlRespectRobots", settingValue: false, description: "Ignore robots.txt." },
  { name: "no-external", type: "boolean", setting: "crawlCheckExternal", settingValue: false, description: "Do not check external links." },
  { name: "follow-nofollow", type: "boolean", setting: "crawlFollowNofollow", settingValue: true, description: "Follow links marked nofollow." },
  { name: "subdomains", type: "boolean", setting: "crawlSubdomains", settingValue: true, description: "Treat subdomains of the start host as internal." },
] as const satisfies readonly FlagDef[];

// ---- Global flags -----------------------------------------------------------------------------------------------

/** Accepted before or after the command. Read as `ctx.flags["<name>"]`. */
export const GLOBAL_FLAGS = [
  { name: "json", type: "boolean", description: "Print JSON (the default when stdout is not a terminal)." },
  { name: "no-json", type: "boolean", description: "Print text even when stdout is not a terminal." },
  { name: "no-progress", type: "boolean", description: "No progress bar." },
  { name: "no-color", type: "boolean", description: "No colours (also NO_COLOR=1)." },
  { name: "quiet", type: "boolean", short: "q", description: "Only results and errors." },
  { name: "verbose", type: "boolean", description: "Also print the crawl's log." },
  { name: "data-dir", type: "string", valueName: "dir", description: "The data folder (default: YELLING_TOAD_DATA_DIR, else the app's)." },
  { name: "help", type: "boolean", short: "h", description: "Show help." },
  { name: "version", type: "boolean", description: "Print the version." },
] as const satisfies readonly FlagDef[];

// ---- Commands ---------------------------------------------------------------------------------------------------

export const COMMAND_TABLE = {
  crawl: {
    summary: "Crawl a site and save the results.",
    description: "Settings come from the flags, then the app's settings, then the defaults (see `config`). Ctrl+C pauses (resumable); a second Ctrl+C stops at once.",
    positionals: [{ name: "url", required: true, description: "The start address; https:// is added when there is no scheme." }],
    flags: [
      { name: "mode", type: "string", choices: CRAWL_MODES, default: "raw", description: "raw fetches HTML; rendered also renders each page in a hidden browser." },
      { name: "name", type: "string", valueName: "text", description: "A name for the crawl (default: the host)." },
      ...CONFIG_FLAGS,
      { name: "export", type: "string", valueName: "file", description: "When the crawl ends, export a view to this file (- for stdout; that needs text output, so add --no-json, and cannot be combined with JSON events)." },
      VIEW, { ...FORMAT, description: "Format of --export." }, FAIL_ON,
    ],
    examples: [`${BIN} crawl example.com`, `${BIN} crawl https://example.com --max-urls 500 --export site.csv`, `${BIN} crawl example.com --json --fail-on error`],
    writes: true,
  },
  resume: {
    summary: "Resume a paused or interrupted crawl.",
    description: "The crawl's saved settings are used; config flags are refused.",
    positionals: [ID],
    flags: [],
    examples: [`${BIN} resume latest`, `${BIN} resume 3f9a`],
    writes: true,
  },
  outputs: {
    summary: "List a crawl's outputs (sitemaps and reports), or make them with --make.",
    description: "Without --make, lists what the crawl's outputs folder holds. With --make, builds the outputs from the output flags, or from the app's settings when none is given (a crawl that has ended: done or stopped).",
    positionals: [ID],
    flags: [{ name: "make", type: "boolean", description: "Make the outputs now (refused while the app is open on this data folder)." }, ...OUTPUT_FLAGS],
    examples: [`${BIN} outputs latest`, `${BIN} outputs latest --make --sitemap --report-md`, `${BIN} outputs 3f9a --make --report-pdf --json`],
    writes: true,
  },
  list: {
    summary: "List the saved crawls, newest first.",
    positionals: [],
    flags: [],
    examples: [`${BIN} list`, `${BIN} list --json`],
    writes: false,
  },
  show: {
    summary: "Show a crawl: status, settings, totals and issue counts.",
    positionals: [ID],
    flags: [],
    examples: [`${BIN} show latest`],
    writes: false,
  },
  delete: {
    summary: "Delete a crawl and its data.",
    positionals: [ID],
    flags: [{ name: "yes", type: "boolean", short: "y", description: "Do not ask (required when stdin is not a terminal)." }],
    examples: [`${BIN} delete 3f9a --yes`],
    writes: true,
  },
  issues: {
    summary: "List the issues a crawl found, with counts.",
    positionals: [ID],
    flags: [{ name: "severity", type: "string", choices: SEVERITY_IDS, description: "Only issues of this severity." }],
    examples: [`${BIN} issues latest`, `${BIN} issues latest --severity error --json`],
    writes: false,
  },
  rows: {
    summary: "Print one page of a view's rows.",
    positionals: [ID],
    flags: [
      VIEW, FILTER, SEARCH, SORT, DIR,
      { name: "offset", type: "number", valueName: "n", default: 0, min: 0, max: 1_000_000_000, description: "Rows to skip." },
      { name: "limit", type: "number", valueName: "n", default: 50, min: 1, max: 500, description: "Rows to print (1..500)." },
    ],
    examples: [`${BIN} rows latest --view titles --filter title_missing`, `${BIN} rows latest --search /blog --limit 100 --json`],
    writes: false,
  },
  export: {
    summary: "Export every row of a view to CSV, JSON or JSON lines.",
    positionals: [ID],
    flags: [
      VIEW, FILTER, SEARCH, FORMAT,
      { name: "output", type: "string", short: "o", valueName: "file", default: "-", description: "The file to write (- for stdout)." },
    ],
    examples: [`${BIN} export latest -o site.csv`, `${BIN} export latest --view response --filter 4xx --format jsonl`],
    writes: false,
  },
  url: {
    summary: "Show one URL in full: fields, headers, issues, redirect chain.",
    positionals: [ID, { name: "address", required: true, description: "The URL's address, or its numeric url id." }],
    flags: [{ name: "links", type: "string", choices: ["inlinks", "outlinks", "images"], description: "Also list its inlinks, outlinks or images." }],
    examples: [`${BIN} url latest https://example.com/about`, `${BIN} url latest 42 --links inlinks`],
    writes: false,
  },
  config: {
    summary: "Show the effective crawl settings and where each came from.",
    positionals: [],
    flags: [...CONFIG_FLAGS],
    examples: [`${BIN} config`, `${BIN} config --concurrency 10 --json`],
    writes: false,
  },
  schema: {
    summary: "Print views, columns, filters, issues, statuses, error and exit codes as JSON.",
    positionals: [],
    flags: [],
    examples: [`${BIN} schema | jq '.views[].id'`],
    writes: false,
  },
  help: {
    summary: "Show help for the CLI or one command.",
    positionals: [{ name: "command", required: false, description: "A command name." }],
    flags: [],
    examples: [`${BIN} help`, `${BIN} help crawl`],
    writes: false,
  },
} as const satisfies Record<string, CommandDef>;

export type CommandName = keyof typeof COMMAND_TABLE;
export const COMMAND_NAMES = Object.keys(COMMAND_TABLE) as CommandName[];
export const isCommandName = (x: unknown): x is CommandName => typeof x === "string" && Object.hasOwn(COMMAND_TABLE, x);

// ---- Types derived from the table -------------------------------------------------------------------------------

type ValueOf<F> =
  F extends { type: "boolean" } ? boolean
  : F extends { type: "number" } ? number
  : F extends { choices: readonly (infer C)[] } ? C
  : string;

/** Flag values by long name. Booleans are always set; a flag with a default is always set; others may be undefined. */
export type FlagValues<Flags extends readonly FlagDef[]> = {
  [F in Flags[number] as F["name"]]: F extends { type: "boolean" } | { default: unknown } ? ValueOf<F> : ValueOf<F> | undefined;
};

/** Positional values by name; an optional one may be undefined. */
export type PositionalValues<P extends readonly PositionalDef[]> = {
  [D in P[number] as D["name"]]: D extends { required: true } ? string : string | undefined;
};

export type CommandFlags<N extends CommandName> = FlagValues<(typeof COMMAND_TABLE)[N]["flags"]>;
export type CommandPositionals<N extends CommandName> = PositionalValues<(typeof COMMAND_TABLE)[N]["positionals"]>;
export type GlobalFlagValues = FlagValues<typeof GLOBAL_FLAGS>;

/** The table entry of a command, widened for code that walks every command (help, schema, args). */
export const commandDef = (name: CommandName): CommandDef => COMMAND_TABLE[name];
