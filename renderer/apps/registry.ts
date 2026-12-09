import type { AppDefinition } from "./types";
import { notes } from "./notes";
import { tasks } from "./tasks";
import { editor } from "./editor";
import { clipboard } from "./clipboard";
import { timer } from "./timer";
import { system } from "./system";
import { news } from "./news";
import { player } from "./player";
import { styleguide } from "./styleguide";

/** The apps every build has. Array order is the sheet number. */
export const BASE_APPS: readonly AppDefinition[] = [notes, tasks, editor, clipboard, timer, system, news, player];

/** Dev-only apps. They go last so Ctrl/Cmd+1..9 never move, and they are absent from release builds. */
export const DEV_APPS: readonly AppDefinition[] = [styleguide];

export const APPS: readonly AppDefinition[] = __STYLEGUIDE__ ? [...BASE_APPS, ...DEV_APPS] : BASE_APPS;
