import { lazy } from "react";
import type { AppDefinition } from "../types";

export const jobs: AppDefinition = {
  id: "jobs",
  name: "Jobs",
  icon: "clock",
  summary: "The crawls waiting their turn, and schedules that add crawls",
  component: lazy(() => import("./JobsApp")),
  commands: [
    { id: "jobs.newSchedule", label: "New schedule", group: "File" },
  ],
};
