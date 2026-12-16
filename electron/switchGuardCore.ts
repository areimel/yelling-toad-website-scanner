// Switches that would let another process drive or inspect the packaged app. Fuses cover Node's own `--inspect`
// (EnableNodeCliInspectArguments); Chromium's remote debugging is a command line switch, so main refuses it itself.
// Pure: no electron import, so a test can load it.

/** Switch names (without the leading dashes) a packaged build refuses. A name also matches `name=value`. */
const REFUSED_PREFIXES = ["remote-debugging-", "remote-allow-origins", "inspect", "debug-brk", "debugger", "js-flags"] as const;

/** The first refused switch in `argv` (as written), or null. Only the part before a bare `--` ends the search. */
export function refusedSwitch(argv: readonly string[]): string | null {
  for (const arg of argv) {
    if (arg === "--") return null;
    if (!arg.startsWith("--")) continue;
    const name = arg.slice(2).split("=", 1)[0].toLowerCase();
    if (REFUSED_PREFIXES.some((p) => name.startsWith(p))) return arg;
  }
  return null;
}

/** What to do about argv: refuse only a packaged build (dev, e2e and capture runs use these switches freely). */
export function switchGuardDecision(argv: readonly string[], packaged: boolean): { refuse: false } | { refuse: true; arg: string } {
  if (!packaged) return { refuse: false };
  const arg = refusedSwitch(argv);
  return arg === null ? { refuse: false } : { refuse: true, arg };
}
