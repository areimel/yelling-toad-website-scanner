# Security policy

## Reporting a vulnerability

Please do not report security problems in a public issue. Report them privately through GitHub's private vulnerability reporting:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability**.
3. Describe the problem, the version or commit you tested, and the steps to reproduce it.

Direct link: https://github.com/areimel/yelling-toad-website-scanner/security/advisories/new

## Supported versions

Yelling Toad is a public beta. Only the latest release receives security fixes. Older releases and unreleased branches are not supported.

## What is in scope

The threat model is described in the "Security model" section of [CLAUDE.md](CLAUDE.md). In short, the parts that matter most are:

- **The app's page is treated as untrusted.** It runs sandboxed with context isolation. The preload script is its only bridge to the main process, and main checks the sender and every argument.
- **Crawled content is hostile input.** Pages, titles, links and headers from a crawled site are shown as text only, read from the database with length limits, and never used to build SQL or a regular expression. CSV cells that start with a formula character are prefixed.
- **Rendered mode uses locked-down windows.** The hidden render windows have no preload and no access to the app, deny permission requests and downloads, and block navigation to anything other than http and https.
- **The command line tool and the render host** check their addresses and messages in the same way as the app.

Crawling localhost and private network addresses is allowed on purpose, so that staging sites can be crawled. A report that only says a crawl can reach such an address is not a vulnerability by itself.

## What to expect

Yelling Toad is maintained by one person. Reports are handled on a best-effort basis. There is no bug bounty.
