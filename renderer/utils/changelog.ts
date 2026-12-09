import raw from "../../CHANGELOG.md?raw";
import { parseChangelog, type ChangelogEntry } from "../../shared/changelog";

export type { ChangelogEntry } from "../../shared/changelog";
export { parseChangelog } from "../../shared/changelog";

export const CHANGELOG: ChangelogEntry[] = parseChangelog(raw);
