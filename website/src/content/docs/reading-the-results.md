---
title: Reading the results
description: What the ten views show, how to filter and search them, how the Issues panel works and how to export a CSV.
order: 2
---

A finished crawl gives you a table of every address it found, and a list of problems to fix. This page explains how to read both.

## The ten views

The tabs above the table are views. Each is a different slice of the same crawl, with its own columns.

| View | What it is for |
| --- | --- |
| Internal | Every address on your site: status, title, description, headings, word count, size, depth and links. Start here. |
| External | Links to other sites, and whether each one works. |
| Response codes | Status codes for every address, including redirects, errors and addresses blocked by robots.txt. |
| URL | A plain list of addresses with indexability, canonical and depth. Good for spotting messy URL patterns. |
| Page titles | Each page's title, its length and whether titles repeat. |
| Meta description | Each page's description, its length and whether descriptions repeat. |
| Headings | The first H1 and H2 on each page, and how many there are. |
| Canonicals | The canonical address each page declares. |
| Directives | Meta robots and X-Robots-Tag values. |
| Images | Every image found, with its size and the number of pages that use it. |

Images only show details such as size and status when you ticked Images under Fetch. Without that, they are listed but not requested.

## Filter, search and sort

Above the table you can narrow what you see.

- **Filter** with the dropdown. Internal can be filtered by file type (HTML, JavaScript, CSS, images, PDF, other). External and Response codes can be filtered by status family (2xx, 3xx, 4xx, 5xx), plus blocked or no response where they apply. Picking an issue in the Issues panel sets this filter too.
- **Search** with the search box. It matches the address and the text columns of the view you are on.
- **Sort** by clicking a column heading.

The row count beside the controls updates as you go.

## The Issues panel

The Issues panel sits beside the table. It groups what the crawl found by severity, and each line shows a count:

- **Errors** are real problems, such as broken pages and redirect loops.
- **Warnings** are likely to hurt, such as a missing description or a redirect chain.
- **Notices** are worth a look, such as a long title.

Click an issue to filter the table to the addresses that have it, in the view that suits it. The full list of checks, with what each one means and how to fix it, is on the [Issue checks](../issue-checks/) page.

Some checks run on each page as it is crawled. The rest need the whole site, so they appear when the crawl finishes: duplicates, broken links, redirect chains and loops, broken canonicals and images without alt text.

## The detail pane

Select any row to open its detail pane. It has five tabs:

- **Details**: status, content type, size, response time, depth, where the address was found, the canonical, meta robots, and whether the page is indexable and why.
- **Inlinks**: the pages that link to this one.
- **Outlinks**: the links on this page.
- **Images**: the images on this page.
- **Headers**: the response headers the server sent.

The Details tab also lists the issues on this address and its redirect chain. You can copy the address or open it in your browser from there.

Inlink counts read 0 while a crawl runs and are filled in when it finishes.

## Export to CSV

Press Export CSV to save a spreadsheet file (or use `Ctrl+E`). It exports the current view with its filter, search and sort, and it includes every matching row, not just the ones loaded on screen.

To export something specific, set it up first: pick the view, choose an issue to filter on, then export.

## What indexable means

A page is indexable when nothing stops search engines from putting it in their results. The Indexable column says Yes or No, and Indexability gives the reason when it is No:

| Reason | What it means |
| --- | --- |
| Noindex | A noindex directive tells search engines to skip it. |
| Canonicalised | Its canonical address points to a different page. |
| Blocked by robots | robots.txt blocks the crawler from it. |
| Redirect | It redirects to another address. |
| Client error | It returns a 4xx error. |
| Server error | It returns a 5xx error. |
| No response | The server gave no response. |
| Not HTML | It is not an HTML page. |

An address that is not indexable is not always a mistake. A redirect or a canonical that points elsewhere is often exactly what you want. Check that the pages you do want found are indexable.
