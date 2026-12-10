/** Copy for the docs pages. Feeds the docs layout, the docs home and the issue checks page. Pure data. */
import { product } from "../product";

export interface DocsPageInfo { slug: string; title: string; description: string; order: number; }

export const docs = {
  title: "Docs",
  description: `How to crawl a site with ${product.name}, read the results, and run crawls on a schedule or from the command line.`,
  heading: "Docs",
  lede: `A short guide to ${product.name}: start a crawl, read what it finds, and keep it running.`,
  onThisPage: "On this page",
  pagesLabel: "Pages",
  navLabel: "Docs pages",
  pagerLabel: "More docs pages",
  previous: "Previous",
  next: "Next",
  help: {
    before: "Can't find what you need?",
    linkText: "Get in touch",
    after: "and say what the docs leave out.",
  },
};

/** The page that is generated from the app's own list of checks, not written as Markdown. */
export const generatedPage: DocsPageInfo = {
  slug: "issue-checks",
  title: "Issue checks",
  description: `Every check ${product.name} runs on a crawl, what it means and how to fix it.`,
  order: 3,
};
