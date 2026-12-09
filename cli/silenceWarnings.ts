// Imported first by cli/main.ts, so it runs before anything loads node:sqlite. Drops only Node's "SQLite is an
// experimental feature" ExperimentalWarning, which would otherwise land on stderr in every command (and break a
// consumer reading JSON errors there); every other warning keeps Node's default handling.
const original = process.emitWarning.bind(process) as (...args: unknown[]) => void;

function isSqliteWarning(warning: unknown, typeOrOptions: unknown): boolean {
  const type = typeof typeOrOptions === "string" ? typeOrOptions
    : typeof typeOrOptions === "object" && typeOrOptions !== null ? (typeOrOptions as { type?: unknown }).type : undefined;
  const name = warning instanceof Error ? warning.name : type;
  const message = warning instanceof Error ? warning.message : String(warning);
  return name === "ExperimentalWarning" && /sqlite/i.test(message);
}

process.emitWarning = ((warning: unknown, ...rest: unknown[]) => {
  if (isSqliteWarning(warning, rest[0])) return;
  original(warning, ...rest);
}) as typeof process.emitWarning;

export {};
