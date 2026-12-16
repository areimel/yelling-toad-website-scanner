/**
 * Facts about the product this site describes. The name, tagline, author and
 * links come from the app's own brand file, so the two cannot drift.
 * No runtime imports beyond that file, so tests can load it under Node.
 */
import { brand } from "../../../shared/brand";

const repo = new URL(brand.links.source).pathname.replace(/^\/+|\/+$/g, "");

/** Name, description, repository, licence and author. Feeds headings, meta tags, JSON-LD, the footer and the title block. */
export const product = {
  name: brand.name,
  shortDescription: brand.tagline,
  description:
    `${brand.name} is a free, open-source desktop app that crawls a website and lists what needs fixing for search: broken links, redirects, missing titles and descriptions, and more. No page limit, no account, and your crawls stay on your computer.`,
  packageName: brand.packageName,
  repo,
  repositoryUrl: brand.links.source,
  releasesUrl: `${brand.links.source}/releases`,
  /** The newest published release. Keeps working when the version changes. */
  latestReleaseUrl: `${brand.links.source}/releases/latest`,
  issuesUrl: brand.links.issues,
  license: "MIT",
  licenseUrl: `${brand.links.source}/blob/main/LICENSE`,
  operatingSystem: "Linux",
  applicationCategory: "DeveloperApplication",
  author: { name: brand.author, url: "https://github.com/areimel" },
};

/** File name of the release .deb for a version. Feeds the download page and the installer text. */
export function debFileName(version = "<version>"): string {
  return `${product.packageName}_${version}_amd64.deb`;
}
