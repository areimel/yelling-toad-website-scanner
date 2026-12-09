// The ordered schema migrations. A new one is a new file and a new entry here; never edit a shipped one.
import { INITIAL } from "./001_initial";
import { CRAWLS } from "./002_crawls";

export interface Migration { version: number; name: string; sql: string }

export const MIGRATIONS: readonly Migration[] = [INITIAL, CRAWLS];
