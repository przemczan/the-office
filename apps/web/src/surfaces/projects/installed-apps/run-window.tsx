import { useQuery } from "@tanstack/react-query";
import type { InstalledApp, RunningChange, RunWithOutput } from "@the-office/contracts";
import { Alert, Badge, Button, Dialog, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { installedAppQueries } from "../../../api/installed-apps.ts";
import { HEALTH_WORDS } from "../../../shell/installed-apps/installed-app-words.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { StreamingTools, useLogFollowing } from "../../../shell/streamed-log-view.tsx";
import { momentWords } from "../../../shell/time.ts";
import { useClock } from "../../../shell/use-clock.ts";
import { useUserName } from "../../../shell/use-user-name.ts";
import { useWithoutBackupStep } from "./change-dialogs.tsx";
import {
  operationLabel,
  READ_AGAIN,
  RUN_AS_WORDS,
  timeLimitWords,
  tookWords,
} from "./installed-app-words.ts";
import { MaskedOutput } from "./masked-output.tsx";
import { byWords, resultBadge, versionChangeWords } from "./record-words.ts";
import { useHeldChanges } from "./use-changes.ts";
import { useNewestReading } from "./use-readings.ts";

/** One run, as it goes on or from the record: what ran, how it stands and its masked output. */
export function RunWindow({
  app,
  runId,
  onClose,
}: {
  readonly app: InstalledApp;
  readonly runId: string;
  readonly onClose: () => void;
}): ReactNode {
  const { data: run } = useQuery(installedAppQueries.run(app.id, runId));
  const [skipping, setSkipping] = useState(false);
  const backToRun = (): void => setSkipping(false);
  const withoutBackup = useWithoutBackupStep(app, backToRun, backToRun);
  const operation = run && (run.updateRunId === null ? run.operation : "update");
  return (
    <Dialog
      size="large"
      keepsHeight
      title={operation ? `${operationLabel(operation)} on ${app.name}` : app.name}
      unsavedChanges={false}
      step={skipping ? withoutBackup : undefined}
      onClose={onClose}
    >
      <RunDetails
        appId={app.id}
        app={app}
        runId={runId}
        onUpdateWithoutBackup={() => setSkipping(true)}
      />
    </Dialog>
  );
}

/** A run's details; `app` is left out for a removed one, whose runs have all ended. */
export function RunDetails({
  appId,
  runId,
  app,
  onUpdateWithoutBackup,
}: {
  readonly appId: string;
  readonly runId: string;
  readonly app?: InstalledApp;
  readonly onUpdateWithoutBackup?: () => void;
}): ReactNode {
  const opened = useQuery(installedAppQueries.run(appId, runId));
  const run = opened.data;
  if (!run) {
    return opened.error && <RefusalAlert title="The run can't be read" error={opened.error} />;
  }
  if (run.backupRunId === null && run.updateRunId === null) return <Run run={run} app={app} />;
  return (
    <UpdateAfterBackup
      appId={appId}
      app={app}
      opened={run}
      backupId={run.backupRunId ?? run.id}
      updateId={run.updateRunId ?? run.id}
      onUpdateWithoutBackup={onUpdateWithoutBackup}
    />
  );
}

/**
 * An update and the backup before it, as two phases over the output of the chosen one. While either
 * runs it shows the one going on, until the user chooses.
 */
function UpdateAfterBackup({
  appId,
  app,
  opened,
  backupId,
  updateId,
  onUpdateWithoutBackup,
}: {
  readonly appId: string;
  readonly app: InstalledApp | undefined;
  readonly opened: RunWithOutput;
  readonly backupId: string;
  readonly updateId: string;
  readonly onUpdateWithoutBackup: (() => void) | undefined;
}): ReactNode {
  const backup = useQuery(installedAppQueries.run(appId, backupId));
  const backupEnded = backup.data !== undefined && backup.data.ending !== null;
  // The update's entry is written as the backup ends, never before.
  const update = useQuery({
    ...installedAppQueries.run(appId, updateId),
    enabled: opened.id === updateId || backupEnded,
  });
  const [chosen, setChosen] = useState<string>();
  const [wentOn, setWentOn] = useState(false);
  const runs = backup.data?.ending === null || update.data?.ending === null;
  if (runs && !wentOn) setWentOn(true);

  const didNotStart = update.data?.ending === "did-not-start";
  const newest = update.data === undefined || didNotStart ? backupId : updateId;
  const shownId = chosen ?? (runs || wentOn || didNotStart ? newest : opened.id);
  const shown = shownId === backupId ? backup : update;
  const phases = [
    { id: backupId, label: "Back up", run: backup.data },
    { id: updateId, label: "Update", run: update.data },
  ];
  return (
    <div className="installed-app-run">
      <div className="installed-app-phases" role="group" aria-label="Phases">
        {phases.map(({ id, label, run }) => (
          <button
            key={id}
            type="button"
            className="installed-app-phase"
            aria-pressed={id === shownId}
            disabled={run === undefined}
            onClick={() => setChosen(id)}
          >
            <PhaseMark run={run} runningChange={app?.runningChange ?? null} />
            {label}
          </button>
        ))}
      </div>
      {didNotStart && (
        <Alert tone="neutral" title="The update didn't start">
          {update.data?.reason}
          {app?.mark === "production" &&
            backup.data?.ending !== "succeeded" &&
            onUpdateWithoutBackup && (
              <UpdateWithoutBackupButton app={app} onClick={onUpdateWithoutBackup} />
            )}
        </Alert>
      )}
      {shown.data ? (
        <Run
          key={shownId}
          run={shown.data}
          app={app}
          reasonShown={didNotStart && shownId === updateId}
        />
      ) : (
        shown.error && <RefusalAlert title="The run can't be read" error={shown.error} />
      )}
    </div>
  );
}

function UpdateWithoutBackupButton({
  app,
  onClick,
}: {
  readonly app: InstalledApp;
  readonly onClick: () => void;
}): ReactNode {
  const held = useHeldChanges(app)("update");
  return (
    <div className="installed-app-note-action">
      <Button
        size="sm"
        variant="danger"
        disabled={held !== undefined}
        title={held}
        onClick={onClick}
      >
        Update without a backup
      </Button>
    </div>
  );
}

function PhaseMark({
  run,
  runningChange,
}: {
  readonly run: RunWithOutput | undefined;
  readonly runningChange: RunningChange | null;
}): ReactNode {
  if (run === undefined) {
    return (
      <span className="installed-app-phase-mark" role="img" aria-label="Not started yet">
        <Icon name="circle-dashed" size={14} />
      </span>
    );
  }
  const { tone, label } = resultBadge(run, runningChange);
  const icon =
    run.ending === "succeeded"
      ? "check"
      : run.ending === "failed"
        ? "x"
        : run.ending === "did-not-start"
          ? "minus"
          : "circle-help";
  return (
    <span className={`installed-app-phase-mark is-${tone}`} role="img" aria-label={label}>
      {tone === "info" ? <span className="live-dot" /> : <Icon name={icon} size={14} />}
    </span>
  );
}

function Run({
  run,
  app,
  reasonShown = false,
}: {
  readonly run: RunWithOutput;
  readonly app: InstalledApp | undefined;
  /** Whether the window says why already. */
  readonly reasonShown?: boolean;
}): ReactNode {
  const userName = useUserName();
  const following = useLogFollowing();
  const runningChange = app?.runningChange ?? null;
  const { tone, label } = resultBadge(run, runningChange);
  const runs = run.ending === null;
  const versions = versionChangeWords(run);
  const lost = runs && runningChange?.runId === run.id ? runningChange.connectionLost : null;
  return (
    <div className="installed-app-run">
      <div className="installed-app-run-head">
        <div className="installed-app-facts">
          <Badge size="sm" tone={tone}>
            {label}
          </Badge>
          <span>{byWords(run, userName)}</span>
          <span>{momentWords(run.at)}</span>
          {run.endedAt === null ? (
            <RunningFor run={run} app={app} />
          ) : (
            run.ending !== "did-not-start" && (
              <span>Took {tookWords(Date.parse(run.endedAt) - Date.parse(run.at))}</span>
            )
          )}
          {versions !== undefined && <span>Version {versions}</span>}
          <span>
            {run.endedAt === null ? "Runs" : "Ran"} as{" "}
            {run.runAs === "root" ? "root" : RUN_AS_WORDS.account.toLowerCase()}
          </span>
          {runs && <span>Closing this window stops nothing</span>}
        </div>
        {runs && lost === null && <StreamingTools following={following} />}
      </div>
      <code className="installed-app-line">{run.commandLine}</code>
      {app && lost !== null && runningChange && (
        <ConnectionLostAlert serverName={app.server.name} change={runningChange} lost={lost} />
      )}
      {run.ending === "not-known" ? (
        <NotKnownAlert run={run} app={app} />
      ) : (
        run.reason !== null &&
        !reasonShown && (
          <Alert tone={tone} title={label}>
            {run.reason}
          </Alert>
        )
      )}
      {runs ? (
        <MaskedOutput
          run={{ ...run, output: run.output ?? "" }}
          label="Output"
          following={following}
        />
      ) : (
        (run.output !== null || run.ending === "succeeded" || run.ending === "failed") && (
          <MaskedOutput run={run} label="Output" newestLast />
        )
      )}
    </div>
  );
}

/** "2 min 4 s of at most 1 h", counting on. */
function RunningFor({
  run,
  app,
}: {
  readonly run: RunWithOutput;
  readonly app: InstalledApp | undefined;
}): ReactNode {
  const now = useClock(1000);
  const command = app?.commands[run.operation];
  const goes = tookWords(Math.max(0, now.getTime() - Date.parse(run.at)));
  // A command changed since it started has another limit than this run.
  return (
    <span>
      {command?.line === run.commandLine
        ? `${goes} of at most ${timeLimitWords(command.timeLimitSeconds)}`
        : goes}
    </span>
  );
}

function ConnectionLostAlert({
  serverName,
  change,
  lost,
}: {
  readonly serverName: string;
  readonly change: RunningChange;
  readonly lost: NonNullable<RunningChange["connectionLost"]>;
}): ReactNode {
  const now = useClock(1000);
  const sinceTry = tookWords(Math.max(0, now.getTime() - Date.parse(lost.triedAt)));
  return (
    <Alert
      tone="warning"
      title={`The connection to ${serverName} was lost at ${momentWords(lost.since)}`}
    >
      The command goes on, on the Server. The Office tries again until{" "}
      {momentWords(change.followedUntil)} and then shows the output from where it stopped. Last try{" "}
      {sinceTry} ago.
    </Alert>
  );
}

function NotKnownAlert({
  run,
  app,
}: {
  readonly run: RunWithOutput;
  readonly app: InstalledApp | undefined;
}): ReactNode {
  return (
    <Alert tone="warning" title="The Office can't tell how this ended">
      {run.reason}
      {app && <StatusSince app={app} run={run} />}
    </Alert>
  );
}

/** What Status read since a run ended, and reading it again. */
function StatusSince({
  app,
  run,
}: {
  readonly app: InstalledApp;
  readonly run: RunWithOutput;
}): ReactNode {
  const { held, reading, readAgain, error } = useNewestReading(app, "status");
  const { status } = app;
  const readSince =
    status !== null && run.endedAt !== null && Date.parse(status.readAt) >= Date.parse(run.endedAt);
  return (
    <>
      {" "}
      {readSince
        ? `Status read since: ${status.version ?? "version not known"}, ${HEALTH_WORDS[status.health].label}.`
        : "Status wasn't read since."}
      {error && <RefusalAlert title="The status wasn't read" error={error} />}
      <div className="installed-app-note-action">
        <Button
          size="sm"
          variant="secondary"
          iconLeft={<Icon name="refresh-cw" size={14} />}
          loading={reading}
          disabled={held !== undefined}
          title={held}
          onClick={readAgain}
        >
          {READ_AGAIN}
        </Button>
      </div>
    </>
  );
}
