import { brand } from "./brand";
import { parseChangelog, type ChangelogEntry } from "./changelog";
import { isVersion } from "./release";

/** File name of the release .deb for a version (the same name the website builds). */
export function debFileName(version: string): string {
  return `${brand.packageName}_${version}_amd64.deb`;
}

/** The changelog entry for a version, or null. */
export function findEntry(md: string, version: string): ChangelogEntry | null {
  return parseChangelog(md).find((e) => e.version === version) ?? null;
}

/** "Yelling Toad 0.1.1", plus ": <headline>" when the entry has its own headline (not the "Version X" fallback). */
export function releaseTitle(entry: ChangelogEntry): string {
  const own = entry.headline && entry.headline !== `Version ${entry.version}`;
  return own ? `${brand.name} ${entry.version}: ${entry.headline}` : `${brand.name} ${entry.version}`;
}

/** The Markdown release notes: the entry's summary and bullets, then an install footer. Throws when there is no section. */
export function releaseNotes(md: string, version: string): string {
  if (!isVersion(version)) throw new Error(`Not a version: ${version}`);
  const entry = findEntry(md, version);
  if (!entry) throw new Error(`CHANGELOG.md has no section for version ${version}`);
  const deb = debFileName(version);
  const lines: string[] = [];
  // The summary falls back to the first bullet; do not print it twice.
  if (entry.summary && entry.summary !== entry.items[0]) lines.push(entry.summary, "");
  for (const item of entry.items) lines.push(`- ${item}`);
  if (entry.items.length > 0) lines.push("");
  lines.push(
    "## Install",
    "",
    `1. Download \`${deb}\` and \`SHA256SUMS\` from the assets below.`,
    `2. Check the download: \`sha256sum -c SHA256SUMS\``,
    `3. Install it: \`sudo apt install ./${deb}\``,
    "",
    `${brand.name} is a beta. This release is for Linux x64 only (Debian and Ubuntu).`,
    "",
  );
  return lines.join("\n");
}
