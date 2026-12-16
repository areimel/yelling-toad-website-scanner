// The command name as people type it; every message that quotes a command uses this.
// The installed wrapper (build/yelling-toad-cli.sh) sets YELLING_TOAD_BIN=yelling-toad-cli, because there
// `yelling-toad` is the app. From source and `pnpm cli` it is the package name.
import { brand } from "../shared/brand";

const BIN_NAME_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;

/** The name from the environment when it is a plain command name, else the default. */
export function resolveBin(env: string | undefined, fallback: string): string {
  return env !== undefined && BIN_NAME_RE.test(env) ? env : fallback;
}

export const BIN = resolveBin(process.env.YELLING_TOAD_BIN, brand.packageName);
