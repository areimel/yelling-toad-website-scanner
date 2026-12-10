export interface ChangelogEntry {
  version: string;
  date: string;
  /** The bold line under the heading, or "Version <version>". */
  headline: string;
  /** The plain text before the first bullet, or the first item, or "". */
  summary: string;
  items: string[];
}

const HEADING_PREFIX = /^##\s/;
const HEADING = /^##\s+(\S+)\s*(?:-\s*)?(.*)$/;
const BULLET = /^\s*[-*]\s+(.*)$/;
const HEADLINE = /^\*\*([^*]+)\*\*$/;

interface Draft {
  entry: ChangelogEntry;
  /** True until the first non-empty line after the heading. */
  headlineOpen: boolean;
  /** True once the first bullet has been seen; prose after that is not a summary. */
  sawBullet: boolean;
  prose: string[];
}

/**
 * Parses CHANGELOG.md: each `## <version> - <date>` heading starts an entry. An optional bold line
 * right after the heading is its headline; plain text before the first bullet is its summary; the
 * `-` or `*` bullets are the items. A heading without a version is skipped (and closes the previous
 * entry), text before the first heading is ignored, and nothing here throws on malformed input.
 */
export function parseChangelog(md: string): ChangelogEntry[] {
  if (typeof md !== "string") return [];
  const entries: ChangelogEntry[] = [];
  let draft: Draft | null = null;
  const finish = (): void => {
    if (!draft) return;
    const { entry, prose } = draft;
    if (!entry.summary) entry.summary = prose.length > 0 ? prose.join(" ") : (entry.items[0] ?? "");
    draft = null;
  };
  for (const line of md.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (HEADING_PREFIX.test(trimmed)) {
      finish();
      const heading = HEADING.exec(trimmed);
      const version = heading?.[1] ?? "";
      if (heading && /\d/.test(version)) {
        const entry: ChangelogEntry = {
          version,
          date: heading[2].trim(),
          headline: `Version ${version}`,
          summary: "",
          items: [],
        };
        entries.push(entry);
        draft = { entry, headlineOpen: true, sawBullet: false, prose: [] };
      }
      continue;
    }
    if (!draft || !trimmed) continue;
    const current: Draft = draft;
    const wasHeadlineOpen = current.headlineOpen;
    current.headlineOpen = false;
    const bullet = BULLET.exec(line);
    if (bullet) {
      current.sawBullet = true;
      if (bullet[1].trim()) current.entry.items.push(bullet[1].trim());
      continue;
    }
    if (current.sawBullet || trimmed.startsWith("#")) continue;
    const headline = wasHeadlineOpen ? HEADLINE.exec(trimmed) : null;
    if (headline && headline[1].trim()) {
      current.entry.headline = headline[1].trim();
      continue;
    }
    current.prose.push(trimmed);
  }
  finish();
  return entries;
}
