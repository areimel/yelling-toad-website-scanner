/** Copy for the home page. Feeds src/pages/index.astro. Pure data, so tests can load it under Node. */
import { product } from "../product";

export const home = {
  title: `${product.name}: ${product.shortDescription}`,
  description: product.description,
  hero: {
    title: "Crawl your whole site. See what needs fixing.",
    lede: `${product.name} is a free desktop app that follows every link on a website and lists the broken links, redirects, missing titles and other problems that hold it back in search. No page limit, no account, and your crawls stay on your computer.`,
    primaryCta: "Download for Linux",
    betaNote: "Public beta: 64-bit Linux only for now, with Windows and macOS not available yet. The package is unsigned and there will be rough edges.",
    betaLinkText: "Report a bug",
    secondaryCta: "Read the docs",
    formCaption: "Type an address, press Start crawl. That is the whole setup.",
  },
  checks: {
    heading: "What it checks",
    intro: "Every page is run through the same list of checks. Each one comes with a line on what it means and what to do about it.",
    linkText: "See every check and what to do about it",
  },
  results: {
    heading: "Read the results your way",
    intro: "Every address the crawl finds is a row you can sort, filter and search.",
    points: [
      { title: "Ten views of one crawl", copy: "Response codes, page titles, meta descriptions, headings, canonicals, directives, images and more. Each view shows the columns that matter for that question." },
      { title: "From a problem to its pages", copy: "Pick an issue and the table narrows to the pages that have it. Select a page to see its details, the links pointing to it and where it redirects." },
      { title: "Take it with you", copy: "Export any view to CSV, with the filter, search and sort you have on screen, for a spreadsheet or a client report." },
    ],
  },
  modes: {
    heading: "Sites built with JavaScript",
    intro: "Some sites only show their content and links after scripts have run. Choose how each crawl reads a page.",
    items: [
      { title: "Raw", copy: "Reads the HTML the server sends. Fast, and right for most sites." },
      { title: "Rendered", copy: "Opens each page in a hidden browser first, so links and content added by JavaScript are found too. It is slower, and it does not scroll or click." },
    ],
  },
  automate: {
    heading: "Run it when you want",
    items: [
      { title: "Queue", copy: "Add crawls while one is running. They start one after another, in the order you set." },
      { title: "Schedules", copy: "Crawl a site once at a set time, or every day, week or month. Schedules run while the app is open or in the tray." },
      { title: "Command line", copy: "Start a crawl from a terminal or a script, export the results, and fail a build when errors turn up." },
    ],
    command: "yelling-toad-cli crawl https://example.com --export site.csv --fail-on error",
    commandLabel: "Crawl, export, and fail on errors",
    linkText: "Command-line guide",
  },
  privacy: {
    heading: "Your crawls stay on your computer",
    intro: "A crawl can show a site before it is public, or a client's problems. None of it goes anywhere.",
    points: [
      "No account, no licence key and no telemetry.",
      "Every crawl is saved as a file on your own disk, and you can reopen it without a connection.",
      "It can crawl staging sites on your own network, which an online crawler cannot reach.",
      "The only request the app makes for itself is a check for a new version, and you can switch that off.",
    ],
  },
  compare: {
    heading: "Compared with Screaming Frog",
    intro: `${product.name} is the same kind of tool as the Screaming Frog SEO Spider, which most people in SEO already know. The difference is in what the free version lets you do.`,
    caption: `${product.name} compared with the free version of the Screaming Frog SEO Spider`,
    columns: { feature: "", ours: product.name, theirs: "Screaming Frog, free version" },
    rows: [
      { feature: "Pages in one crawl", ours: "No limit", theirs: "Up to 500 URLs" },
      { feature: "Sites built with JavaScript", ours: "Included", theirs: "Needs a paid licence" },
      { feature: "Saving a crawl and reopening it", ours: "Included", theirs: "Needs a paid licence" },
      { feature: "Scheduled crawls", ours: "Included, while the app is open", theirs: "Needs a paid licence" },
      { feature: "Changing how a crawl runs", ours: "Every setting", theirs: "Restricted" },
      { feature: "Cost of removing the limits", ours: "Nothing to remove", theirs: "£199 a year for each user" },
      { feature: "Runs on", ours: "Linux today (beta); no Windows or macOS build yet", theirs: "Windows, macOS and Linux" },
    ],
    honest: `The paid SEO Spider does a good deal that ${product.name} does not, such as custom search and extraction and its links to Google Analytics, Search Console and PageSpeed Insights. If you need those, it is the tool to buy. ${product.name} covers the everyday audit and holds nothing back.`,
    source: {
      before: "Screaming Frog's side was checked against its own website in December 2026. See its",
      linkText: "pricing page",
      href: "https://www.screamingfrog.co.uk/seo-spider/pricing/",
      after: `for the current details. ${product.name} is not connected with Screaming Frog.`,
    },
  },
  closing: {
    heading: "Start with your own site",
    text: "It is free, and the first crawl takes a minute to set up.",
  },
};
