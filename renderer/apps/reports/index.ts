import { lazy } from "react";
import type { AppDefinition } from "../types";

export const reports: AppDefinition = {
  id: "reports",
  name: "Reports",
  icon: "report",
  summary: "Reports and sitemaps made from your crawls",
  component: lazy(() => import("./ReportsApp")),
  commands: [
    { id: "reports.make", label: "Make outputs…", group: "File" },
  ],
};
