import { useState } from "react";
import { Tabs } from "../../components/common/Tabs";
import { Toolbar } from "../../components/common/Toolbar";
import { useCollection } from "../../hooks/useCollection";
import { useTitleInfo } from "../../shell/ShellContext";
import { QueueTab } from "./QueueTab";
import { SchedulesTab } from "./SchedulesTab";
import { tabCounts } from "./jobsModel";
import "./jobs.css";

type TabId = "queue" | "schedules";

export default function JobsApp() {
  const [tab, setTab] = useState<TabId>("queue");
  const jobs = useCollection("jobs");
  const schedules = useCollection("schedules");
  const counts = tabCounts(jobs.items, schedules.items);

  useTitleInfo({ count: `${counts.queue} waiting` });

  return (
    <div className="app-root jobs">
      <Toolbar label="Jobs" inset="page" className="jobs-bar">
        <h1 className="jobs-title">Jobs</h1>
      </Toolbar>
      <Tabs<TabId> label="Jobs" className="jobs-tabs" panelId="jobs-panel" value={tab} onChange={setTab}
        tabs={[{ id: "queue", label: "Queue", count: counts.queue }, { id: "schedules", label: "Schedules", count: counts.schedules }]} />
      <div className="jobs-panel" id="jobs-panel" role="tabpanel">
        {tab === "queue" ? <QueueTab /> : <SchedulesTab />}
      </div>
    </div>
  );
}
