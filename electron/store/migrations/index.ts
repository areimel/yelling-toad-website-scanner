// The ordered schema migrations. A new one is a new file and a new entry here; never edit a shipped one.
import { INITIAL } from "./001_initial";
import { CRAWLS } from "./002_crawls";
import { JOBS } from "./003_jobs";
import { OUTPUTS } from "./004_outputs";

export interface Migration { version: number; name: string; sql: string }

export const MIGRATIONS: readonly Migration[] = [INITIAL, CRAWLS, JOBS, OUTPUTS];
