import { Link } from "@tanstack/react-router";
import type { InstalledApp } from "@the-office/contracts";
import { Alert, Button, Card, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { useCopyText } from "../../../shell/copy-text.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { momentWords } from "../../../shell/time.ts";
import { useOpenInstalledApp } from "./installed-app-context.ts";
import { READ_AGAIN, SHOW_THE_SETUP_COMMAND } from "./installed-app-words.ts";
import { MaskedOutput } from "./masked-output.tsx";
import { useNewestReading, useReadIfOld } from "./use-readings.ts";

/** What the Logs command printed, masked, newest last; opening it reads again when it is old. */
export function InstalledAppLogsTab(): ReactNode {
  const app = useOpenInstalledApp();
  const { reading: opening } = useReadIfOld([app.id], "logs");
  const { run, loading, error, notRead, readAgain, held, reading } = useNewestReading(app, "logs");
  const copyText = useCopyText();
  const readable = app.commands.logs !== null && app.setup.state !== "not-set-up";
  const params = { projectId: app.projectId, installedAppId: app.id };
  const output = run?.output ?? "";
  return (
    <Card
      title={
        <span className="project-block-title">
          <Icon name="scroll-text" size={15} strokeWidth={1.6} />
          Logs
        </span>
      }
      actions={
        <>
          {run && (
            <span className="installed-app-read-at">Read {momentWords(run.endedAt ?? run.at)}</span>
          )}
          {output !== "" && (
            <Button
              size="sm"
              variant="ghost"
              iconLeft={<Icon name="copy" size={14} />}
              onClick={() => copyText(output)}
            >
              Copy
            </Button>
          )}
          {readable && (
            <Button
              size="sm"
              variant="ghost"
              iconLeft={<Icon name="refresh-cw" size={14} />}
              loading={reading || opening}
              disabled={held !== undefined}
              title={held}
              onClick={readAgain}
            >
              {READ_AGAIN}
            </Button>
          )}
        </>
      }
      footer={
        <>
          What the Logs command prints, newest last. Known secrets and what looks like one are
          hidden;{" "}
          <Link to="/projects/$projectId/installed-apps/$installedAppId/commands" params={params}>
            Texts to hide
          </Link>{" "}
          adds more.
        </>
      }
    >
      <div className="installed-app-stack">
        {error && <RefusalAlert title="The logs weren't read" error={error} />}
        {notRead !== undefined && (
          <Alert tone="warning" title="The logs weren't read">
            {notRead}
            {run && " What shows here is older."}
          </Alert>
        )}
        {run?.ending === "failed" && (
          <Alert tone="danger" title={`The Logs command failed with exit code ${run.exitCode}`}>
            {run.reason ?? "What it printed shows below."}
          </Alert>
        )}
        {run ? (
          <MaskedOutput run={run} label="Logs" newestLast />
        ) : (
          !loading && <NoLogsYet app={app} opening={opening} />
        )}
      </div>
    </Card>
  );
}

function NoLogsYet({
  app,
  opening,
}: {
  readonly app: InstalledApp;
  readonly opening: boolean;
}): ReactNode {
  const params = { projectId: app.projectId, installedAppId: app.id };
  if (app.commands.logs === null) {
    return (
      <div className="installed-app-none">
        <p>No Logs command yet.</p>
        <Link
          className="link-button"
          to="/projects/$projectId/installed-apps/$installedAppId/commands"
          params={params}
        >
          Set it
        </Link>
      </div>
    );
  }
  if (app.setup.state === "not-set-up") {
    return (
      <div className="installed-app-none">
        <p>The logs show here once the setup is run on the Server.</p>
        <Link
          className="link-button"
          to="/projects/$projectId/installed-apps/$installedAppId/server-setup"
          params={params}
        >
          {SHOW_THE_SETUP_COMMAND}
        </Link>
      </div>
    );
  }
  return <p className="installed-app-quiet">{opening ? "Reading the logs…" : "Not read yet."}</p>;
}
