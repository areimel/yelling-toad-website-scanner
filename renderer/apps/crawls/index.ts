import { lazy } from "react";
import type { AppDefinition } from "../types";

export const crawls: AppDefinition = {
  id: "crawls",
  name: "Crawls",
  icon: "history",
  summary: "Saved crawls, and where a new one starts",
  component: lazy(() => import("./CrawlsApp")),
  commands: [
    { id: "crawls.new", label: "New crawl", group: "File", keys: ["n"] },
  ],
};
