import { Link, useNavigate } from "@tanstack/react-router";
import type { InstalledApp } from "@the-office/contracts";
import { Alert, Button, Card, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { InstalledAppHealthNow } from "../../../shell/installed-apps/installed-app-parts.tsx";
import { MarkdownText } from "../../../shell/markdown-text.tsx";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { momentWords } from "../../../shell/time.ts";
import { ProjectBlock } from "../project-block.tsx";
import { GetItRunning } from "./get-it-running.tsx";
import { useOpenInstalledApp } from "./installed-app-context.ts";
import { isNew, READ_AGAIN } from "./installed-app-words.ts";
import { MaskedOutput, type OutputMark } from "./masked-output.tsx";
import { comesToWords, levelName } from "./permission-words.ts";
import { RecordList } from "./record-list.tsx";
import { ToolsReadingCard } from "./tools-reading-card.tsx";
import { useNewestReading } from "./use-readings.ts";

const LAST_RUNS = 3;

/** An open app's Overview: its status and last runs, what Agents and tools may do and its Notes, or a new app's first steps. */
export function InstalledAppOverviewTab(): ReactNode {
  const app = useOpenInstalledApp();
  if (isNew(app)) return <GetItRunning app={app} />;
  return (
    <div className="installed-app-columns">
      <div className="installed-app-column">
        <StatusCard app={app} />
        <LastRunsCard app={app} />
      </div>
      <div className="installed-app-column">
        <AgentsCard app={app} />
        <ToolsReadingCard app={app} />
        <NotesCard app={app} />
      </div>
    </div>
  );
}

function StatusCard({ app }: { readonly app: InstalledApp }): ReactNode {
  const { run, error, notRead, readAgain, held, reading } = useNewestReading(app, "status");
  const { server, status, statusFields } = app;
  if (status === null) return null;
  const healthIsNow = server.state === "reachable";
  return (
    <ProjectBlock
      icon="activity"
      title="Status"
      actions={
        <>
          <span className="installed-app-read-at">Read {momentWords(status.readAt)}</span>
          <Button
            size="sm"
            variant="ghost"
            iconLeft={<Icon name="refresh-cw" size={14} />}
            loading={reading}
            disabled={held !== undefined}
            title={held}
            onClick={readAgain}
          >
            {READ_AGAIN}
          </Button>
        </>
      }
    >
      <div className="installed-app-stack">
        {error && <RefusalAlert title="The status wasn't read" error={error} />}
        {notRead !== undefined && (
          <Alert tone="warning" title="The newest status wasn't read">
            {notRead} What shows here is older.
          </Alert>
        )}
        <dl className="installed-app-readings">
          <div>
            <dt>Version</dt>
            <dd>
              <strong>{status.version ?? "Not known"}</strong>
              <small>
                {status.versionLine === null ? (
                  statusFields.versionFollows === "" ? (
                    "No text says where the version is."
                  ) : (
                    <>
                      No version after <code>{statusFields.versionFollows}</code>
                    </>
                  )
                ) : (
                  <>
                    After <code>{statusFields.versionFollows}</code>, line {status.versionLine + 1}
                  </>
                )}
              </small>
            </dd>
          </div>
          <div>
            <dt>Health</dt>
            <dd>
              <InstalledAppHealthNow app={app} />
              {healthIsNow && (
                <small>
                  {status.healthReason}
                  {status.healthLine !== null && ` Line ${status.healthLine + 1}.`}
                </small>
              )}
            </dd>
          </div>
        </dl>
        {run && <MaskedOutput run={run} label="Status output" marks={marksOf(app)} />}
      </div>
    </ProjectBlock>
  );
}

/** The newest changes, each opening its run. */
function LastRunsCard({ app }: { readonly app: InstalledApp }): ReactNode {
  const navigate = useNavigate();
  return (
    <div className="installed-app-record-card">
      <Card
        padding="none"
        title={
          <span className="project-block-title">
            <Icon name="history" size={15} strokeWidth={1.6} />
            Last runs
          </span>
        }
        actions={
          <Link
            className="project-block-link"
            to="/projects/$projectId/installed-apps/$installedAppId/record"
            params={{ projectId: app.projectId, installedAppId: app.id }}
          >
            The whole record
          </Link>
        }
      >
        <RecordList
          appId={app.id}
          show="changes"
          runningChange={app.runningChange}
          newest={LAST_RUNS}
          onOpenRun={(run) => void navigate({ to: ".", search: { run } })}
        />
      </Card>
    </div>
  );
}

/** The texts version and health were read from, as the service read them. */
function marksOf({ server, status, statusFields }: InstalledApp): OutputMark[] {
  if (status === null) return [];
  const { version, versionLine, health, healthLine } = status;
  const marks: OutputMark[] = [];
  if (version !== null && versionLine !== null) {
    marks.push({ line: versionLine, text: version, tone: "read" });
  }
  // While its Server can't be talked to, the output is of a health that may have gone since.
  if (healthLine !== null && server.state === "reachable") {
    const bad = health === "unhealthy";
    const texts = bad ? statusFields.unhealthyTexts : statusFields.healthyTexts;
    marks.push(...texts.map((text) => ({ text, tone: bad ? "bad" : "good" }) as const));
  }
  return marks;
}

/** The level the app's settings fit and what it comes to. */
function AgentsCard({ app }: { readonly app: InstalledApp }): ReactNode {
  return (
    <ProjectBlock
      icon="shield"
      title="What Agents may do"
      actions={
        <Link
          className="project-block-link"
          to="/projects/$projectId/installed-apps/$installedAppId/permissions"
          params={{ projectId: app.projectId, installedAppId: app.id }}
        >
          Permissions
        </Link>
      }
    >
      <p className="project-block-text">
        <b>{levelName(app.permissions)}.</b> {comesToWords(app.permissions)}
      </p>
    </ProjectBlock>
  );
}

function NotesCard({ app }: { readonly app: InstalledApp }): ReactNode {
  const toNotes = (words: string): ReactNode => (
    <Link
      className="project-block-link"
      to="/projects/$projectId/installed-apps/$installedAppId/notes"
      params={{ projectId: app.projectId, installedAppId: app.id }}
    >
      {words}
    </Link>
  );
  const { text } = app.notes;
  return (
    <ProjectBlock icon="notebook-text" title="Notes" actions={text !== "" && toNotes("All Notes")}>
      {text === "" ? (
        <p className="project-block-text">
          None yet. {toNotes("Write the paths, useful commands and quirks of this app")}
        </p>
      ) : (
        <div className="installed-app-notes-start">
          <MarkdownText text={text} />
        </div>
      )}
    </ProjectBlock>
  );
}
