/**
 * Shared copy and data used on more than one page.
 * To rebrand, edit the files in this folder.
 */
import { product } from "./product";

/** Footer text. Feeds the footer and the title block. */
export const footer = {
  navLabel: "Footer navigation",
  repositoryLabel: "Source on GitHub",
  authorCredit: `Made by ${product.author.name}`,
  licenseNote: `Released under the ${product.license} licence.`,
};

/** Page title and social defaults. Feeds SiteLayout. */
export const meta = {
  homeTitle: `${product.name}: ${product.shortDescription}`,
  titleSuffix: product.name,
  socialImageAlt: `${product.name}: ${product.shortDescription}`,
  /** Browser chrome colour per scheme; keep equal to --bg in src/styles/global.css. */
  themeColors: { light: "#dde2c9", dark: "#292b1f" },
};
