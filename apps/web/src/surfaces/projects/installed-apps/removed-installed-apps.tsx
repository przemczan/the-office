import type { RecordShows, RemovedInstalledApp } from "@the-office/contracts";
import { Button, Dialog, FoldButton, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { momentWords } from "../../../shell/time.ts";
import { useUserName } from "../../../shell/use-user-name.ts";
import { CommandBox } from "./command-box.tsx";
import { FullAccessRemoval } from "./full-access-dialogs.tsx";
import { RecordList, RecordNarrowing } from "./record-list.tsx";
import { RunDetails } from "./run-window.tsx";

/** The list's foot: the apps removed, each with its removal command and its record. */
export function RemovedInstalledApps({
  removed,
}: {
  readonly removed: readonly RemovedInstalledApp[];
}): ReactNode {
  const [unfolded, setUnfolded] = useState(false);
  const [recordOf, setRecordOf] = useState<RemovedInstalledApp>();
  const userName = useUserName();
  return (
    <div className="removed-installed-apps">
      <FoldButton unfolded={unfolded} onClick={() => setUnfolded(!unfolded)}>
        {removed.length === 1 ? "1 removed app" : `${removed.length} removed apps`}
      </FoldButton>
      {unfolded && (
        <ul aria-label="Removed apps">
          {removed.map((app) => (
            <li key={app.id}>
              <span>
                <b>{app.name}</b> on {app.serverName}, removed {momentWords(app.removedAt)} by{" "}
                {userName(app.removedBy, "you")}
              </span>
              <CommandBox
                label={`${app.name}'s removal command`}
                command={app.removalCommand}
                copyLabel="Copy the removal command"
                copied={`Copied. Paste it on ${app.serverName}.`}
              >
                <Button
                  variant="secondary"
                  iconLeft={<Icon name="history" size={14} />}
                  aria-label={`${app.name}'s record`}
                  onClick={() => setRecordOf(app)}
                >
                  Its record
                </Button>
              </CommandBox>
              {app.fullAccessRemovalCommand !== null && (
                <>
                  <span>Its Full access has an account of its own there. This removes it:</span>
                  <FullAccessRemoval
                    serverName={app.serverName}
                    command={app.fullAccessRemovalCommand}
                  />
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {recordOf && <RemovedRecordWindow app={recordOf} onClose={() => setRecordOf(undefined)} />}
    </div>
  );
}

/** A removed app's record; a run shows in the record's place, as no window opens over another. */
function RemovedRecordWindow({
  app,
  onClose,
}: {
  readonly app: RemovedInstalledApp;
  readonly onClose: () => void;
}): ReactNode {
  const [show, setShow] = useState<RecordShows>("all");
  const [runId, setRunId] = useState<string>();
  return (
    <Dialog
      size="large"
      keepsHeight
      title={`${app.name}'s record`}
      unsavedChanges={false}
      actions={
        runId !== undefined && (
          <Button variant="secondary" onClick={() => setRunId(undefined)}>
            Back to the record
          </Button>
        )
      }
      onClose={onClose}
    >
      {runId === undefined ? (
        <div className="installed-app-stack">
          <RecordNarrowing show={show} change={setShow} />
          <RecordList appId={app.id} show={show} onOpenRun={setRunId} />
        </div>
      ) : (
        <RunDetails appId={app.id} runId={runId} onClose={onClose} />
      )}
    </Dialog>
  );
}
