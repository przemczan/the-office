import { useQuery } from "@tanstack/react-query";
import type { RunWithOutput } from "@the-office/contracts";
import { Alert, Badge, Dialog } from "@the-office/ui";
import type { ReactNode } from "react";
import { installedAppQueries } from "../../../api/installed-apps.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { momentWords } from "../../../shell/time.ts";
import { useUserName } from "../../../shell/use-user-name.ts";
import { operationLabel, RUN_AS_WORDS, tookWords } from "./installed-app-words.ts";
import { MaskedOutput } from "./masked-output.tsx";
import { byWords, resultBadge } from "./record-words.ts";

/** One run from the record: what ran, how it ended and its masked output. */
export function RunWindow({
  appId,
  appName,
  runId,
  onClose,
}: {
  readonly appId: string;
  readonly appName: string;
  readonly runId: string;
  readonly onClose: () => void;
}): ReactNode {
  const { data } = useQuery(installedAppQueries.run(appId, runId));
  return (
    <Dialog
      size="large"
      keepsHeight
      title={data ? `${operationLabel(data.operation)} on ${appName}` : appName}
      unsavedChanges={false}
      onClose={onClose}
    >
      <RunDetails appId={appId} runId={runId} />
    </Dialog>
  );
}

export function RunDetails({
  appId,
  runId,
}: {
  readonly appId: string;
  readonly runId: string;
}): ReactNode {
  const run = useQuery(installedAppQueries.run(appId, runId));
  if (run.error) return <RefusalAlert title="The run can't be read" error={run.error} />;
  if (!run.data) return null;
  return <Run run={run.data} />;
}

function Run({ run }: { readonly run: RunWithOutput }): ReactNode {
  const userName = useUserName();
  const { tone, label } = resultBadge(run.ending);
  return (
    <div className="installed-app-run">
      <div className="installed-app-facts">
        <Badge size="sm" tone={tone}>
          {label}
        </Badge>
        <span>{byWords(run, userName)}</span>
        <span>{momentWords(run.at)}</span>
        {run.endedAt !== null && (
          <span>Took {tookWords(Date.parse(run.endedAt) - Date.parse(run.at))}</span>
        )}
        <span>Ran as {run.runAs === "root" ? "root" : RUN_AS_WORDS.account.toLowerCase()}</span>
      </div>
      <code className="installed-app-line">{run.commandLine}</code>
      {run.reason !== null && (
        <Alert tone={run.ending === "failed" ? "danger" : "warning"} title={label}>
          {run.reason}
        </Alert>
      )}
      {(run.output !== null || run.ending === "succeeded" || run.ending === "failed") && (
        <MaskedOutput run={run} label="Output" newestLast />
      )}
    </div>
  );
}
