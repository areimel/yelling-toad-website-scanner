import { lazy } from "react";
import type { AppDefinition } from "../types";

export const crawler: AppDefinition = {
  id: "crawler",
  name: "Crawler",
  icon: "crawl",
  summary: "The crawl workspace: pages, issues and link detail",
  component: lazy(() => import("./CrawlerApp")),
  commands: [
    { id: "crawler.start", label: "Start crawl", group: "Crawl" },
    { id: "crawler.pause", label: "Pause crawl", group: "Crawl" },
    { id: "crawler.resume", label: "Resume crawl", group: "Crawl" },
    { id: "crawler.stop", label: "Stop crawl", group: "Crawl" },
    { id: "crawler.export", label: "Export CSV", group: "Crawl", accelerator: "CmdOrCtrl+E" },
    { id: "crawler.focusSearch", label: "Search this table", group: "Crawl", keys: ["/"] },
  ],
};
