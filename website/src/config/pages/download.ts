/** Copy for the download page. Feeds src/pages/download.astro. */
import { product } from "../product";

export const download = {
  title: "Download",
  description: `${product.name} is in public beta for Linux x64. Install it on Ubuntu, Debian or Pop!_OS with one command, or download the .deb from GitHub releases.`,
  heading: "Download",
  lede: `${product.name} is free and has no page limit, account or licence key. Install it on Linux, point it at a website and see what needs fixing.`,
  beta: {
    heading: "Public beta",
    text: "This is the first public beta, version 0.1.1. It is built for 64-bit Linux only, as a .deb package. Windows and macOS builds are not available yet. The package is not code-signed, so check its checksum before you install it. Expect rough edges.",
    reportBefore: "If something breaks, please",
    reportLinkText: "report it on GitHub",
    reportAfter: "with your system and what you were crawling.",
  },
  install: {
    heading: "Install with one command",
    text: "The script finds the latest release, checks the .deb against the release's SHA256SUMS file and installs it with apt. If the checksum is missing, does not list the file or does not match, it stops and installs nothing. It asks for your password through sudo.",
    commandLabel: "Install command",
  },
  manual: {
    heading: "Install by hand",
    beforeReleases: "Open the",
    releasesLinkText: "latest release",
    afterReleases: "on GitHub and download two files: the package, named",
    andSums: "and",
    afterSums: ". Then, in the folder you saved them in, check the package and install it:",
    commandLabel: "Check and install commands",
    sumsNote: "The check prints the file name followed by OK. If it prints FAILED or an error, do not install the file.",
    beforeScript: "Want to see what the install command does? You can",
    scriptLinkText: "read the script",
    afterScript: "before you run it.",
  },
  cli: {
    before: "The package also installs a command-line tool, run as",
    command: "yelling-toad-cli",
    middle: "for crawls from a terminal or a script. See the",
    linkText: "command-line guide",
    after: ".",
  },
  otherSystems: {
    heading: "Windows and macOS",
    text: "There are no Windows or macOS builds yet. Leave your email below to hear about new releases.",
  },
  requirements: {
    heading: "What you need",
    items: [
      { term: "Status", detail: "Public beta, unsigned" },
      { term: "Computer", detail: "64-bit Linux (x64)" },
      { term: "System", detail: "A Debian-based system such as Ubuntu, Debian or Pop!_OS" },
    ],
  },
  source: {
    before: "The source is on GitHub if you would rather build it yourself:",
    linkText: "view the repository",
    after: ".",
  },
  bugReport: {
    before: "Found a bug?",
    linkText: "Report it on GitHub",
    after: "with your system and what you were crawling.",
  },
};
