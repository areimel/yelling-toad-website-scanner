/** Copy for the download page. Feeds src/pages/download.astro. */
import { product } from "../product";

export const download = {
  title: "Download",
  description: `Install ${product.name} on Ubuntu, Debian or Pop!_OS with one command, or download the .deb from GitHub releases.`,
  heading: "Download",
  lede: `${product.name} is free and has no page limit, account or licence key. Install it on Linux, point it at a website and see what needs fixing.`,
  install: {
    heading: "Install with one command",
    text: "The script finds the newest release, checks its checksum and installs the package with apt. It asks for your password through sudo.",
    commandLabel: "Install command",
  },
  manual: {
    heading: "Install by hand",
    beforeReleases: "Open the",
    releasesLinkText: "releases page",
    afterReleases: "and download the file named",
    beforeInstall: "Then install it from the folder you saved it in with",
    afterInstall: "You can compare its checksum with the SHA256SUMS file on the same release first.",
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
    text: "Versions for Windows and macOS are on the way. Leave your email below to hear when they are ready.",
  },
  requirements: {
    heading: "What you need",
    items: [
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
