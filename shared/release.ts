import { brand } from "./brand";

/** A semver-like version: major.minor.patch with an optional prerelease suffix. */
export const VERSION_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
export const MAX_VERSION_LEN = 40;

export function isVersion(s: unknown): s is string {
  return typeof s === "string" && s.length <= MAX_VERSION_LEN && VERSION_RE.test(s);
}

interface ParsedVersion {
  core: [number, number, number];
  pre: string | null;
}

function parseVersion(version: string): ParsedVersion {
  const dash = version.indexOf("-");
  const core = (dash === -1 ? version : version.slice(0, dash)).split(".").map(Number) as [number, number, number];
  return { core, pre: dash === -1 ? null : version.slice(dash + 1) };
}

/**
 * Orders two versions: major, minor and patch numerically; a version with a prerelease suffix sorts
 * before the same version without one; two prereleases compare as strings. Negative when `a` is older.
 */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a);
  const y = parseVersion(b);
  for (let i = 0; i < 3; i++) {
    if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
  }
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1;
  if (y.pre === null) return -1;
  return x.pre < y.pre ? -1 : 1;
}

/** The GitHub release page for a version's tag (`v<version>`). */
export function releaseUrl(version: string): string {
  if (!isVersion(version)) throw new Error(`Not a version: ${String(version)}`);
  return `${brand.links.source}/releases/tag/v${version}`;
}

/** The GitHub API address of the latest release, for the same repository as `brand.links.source`. */
export function latestReleaseApiUrl(): string {
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/]+?)\/?$/.exec(brand.links.source);
  if (!match) throw new Error(`Not a GitHub repository: ${brand.links.source}`);
  return `https://api.github.com/repos/${match[1]}/${match[2]}/releases/latest`;
}
