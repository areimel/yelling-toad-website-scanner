// The registry: one function per command of the table. A command missing here fails the typecheck.
import type { ParsedCli, ParsedCommand } from "../args";
import type { CommandName } from "../commandTable";
import type { Context } from "../context";
import { config } from "./config";
import { crawl } from "./crawl";
import { deleteCmd } from "./delete";
import { exportCmd } from "./exportCmd";
import { help } from "./help";
import { issues } from "./issues";
import { list } from "./list";
import { outputsCmd } from "./outputs";
import { resume } from "./resume";
import { rows } from "./rows";
import { schema } from "./schema";
import { show } from "./show";
import { url } from "./url";

/**
 * A command: prints through `ctx.out` and returns the exit code (0, or ERROR_CODES[code].exit for an outcome that
 * is not an exception, such as FAIL_ON). Errors are thrown (CliError, or a core's Error that toCliError maps);
 * run.ts reports them and sets the exit code. Never call process.exit.
 */
export type Command<N extends CommandName = CommandName> = (ctx: Context, args: ParsedCommand<N>) => Promise<number>;

export const COMMANDS: { [N in CommandName]: Command<N> } = {
  crawl, resume, outputs: (ctx, args) => outputsCmd(ctx, args), list, show, delete: deleteCmd, issues, rows, export: exportCmd, url, config, schema, help,
};

/** Runs the command `args` names (TypeScript cannot correlate the union with the registry, hence the one cast). */
export function dispatch(ctx: Context, args: ParsedCli["command"]): Promise<number> {
  return (COMMANDS[args.name] as Command)(ctx, args as ParsedCommand);
}
