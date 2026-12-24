import { useNavigate } from "@tanstack/react-router";
import type { RecordShows } from "@the-office/contracts";
import { Card, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { useOpenInstalledApp } from "./installed-app-context.ts";
import { RecordList, RecordNarrowing } from "./record-list.tsx";

export const RECORD_FOOT =
  "Status and Logs are kept 30 days, everything else until the Project is removed, its output 90 days. Nobody can edit or delete an entry.";

/** Everything done on the app, newest first. */
export function InstalledAppRecordTab(): ReactNode {
  const app = useOpenInstalledApp();
  const navigate = useNavigate();
  const [show, setShow] = useState<RecordShows>("all");
  return (
    <div className="installed-app-record-card">
      <Card
        padding="none"
        title={
          <span className="project-block-title">
            <Icon name="history" size={15} strokeWidth={1.6} />
            Record
          </span>
        }
        actions={<RecordNarrowing show={show} change={setShow} />}
        footer={RECORD_FOOT}
      >
        <RecordList
          appId={app.id}
          show={show}
          runningChange={app.runningChange}
          onOpenRun={(run) => void navigate({ to: ".", search: { run } })}
        />
      </Card>
    </div>
  );
}
