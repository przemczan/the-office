import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { InstalledAppSummary, Project } from "@the-office/contracts";
import { Button, Card, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import {
  INSTALLED_APPS,
  installedAppQueries,
  readInstalledApp,
} from "../../../api/installed-apps.ts";
import {
  FullAccessBadge,
  InstalledAppHealthMark,
  InstalledAppMarkBadge,
  ReachedWithFullAccess,
} from "../../../shell/installed-apps/installed-app-parts.tsx";
import { readingWords } from "../../../shell/installed-apps/installed-app-words.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { SERVER_STATE_BADGES } from "../../../shell/server-words.ts";
import { useOpenProject } from "../project-page.tsx";
import { AddInstalledAppDialog } from "./add-installed-app-dialog.tsx";
import { ADD_AN_INSTALLED_APP, installedAppsOf, READ_AGAIN } from "./installed-app-words.ts";
import { agentsReachWords, levelName } from "./permission-words.ts";
import { RemovedInstalledApps } from "./removed-installed-apps.tsx";
import { useHeldByFireAlarm, useReadIfOld } from "./use-readings.ts";
import "./installed-apps.css";

/**
 * Where the Project's app runs (spec screens/project-page.md, "The Installed apps list"): its
 * Installed apps in the order added, each opening its own page. Opening the list has each one's
 * status read where it is too old.
 */
export function ProjectInstalledAppsSection(): ReactNode {
  const project = useOpenProject();
  const listed = useQuery(installedAppQueries.ofProject(project.id));
  const [adding, setAdding] = useState(false);
  const apps = listed.data?.apps ?? [];
  const removed = listed.data?.removed ?? [];
  const { reading } = useReadIfOld(
    apps.map(({ id }) => id),
    "status",
  );
  const title = installedAppsOf(project.name);
  if (listed.error) return <RefusalAlert title={`${title} can't be read`} error={listed.error} />;
  if (!listed.data) return null;
  return (
    <div className="installed-apps">
      <Card
        padding="none"
        title={
          <span className="project-block-title">
            <Icon name="server" size={15} strokeWidth={1.6} />
            {title}
            {apps.length > 0 && <span className="installed-apps-count">{apps.length}</span>}
          </span>
        }
        subtitle={
          apps.length > 0
            ? `Where ${project.name} runs. Each app has its own commands, Notes and permissions.`
            : undefined
        }
        actions={
          apps.length > 0 && (
            <>
              <ReadEveryAppAgain apps={apps} reading={reading} />
              <AddButton onClick={() => setAdding(true)} />
            </>
          )
        }
        footer={removed.length > 0 && <RemovedInstalledApps removed={removed} />}
      >
        {apps.length === 0 ? (
          <div className="installed-apps-empty">
            <p>
              No Installed app yet. Add the Server {project.name} runs on to see its version, health
              and logs here, and to restart, back up and update it.
            </p>
            <AddButton primary onClick={() => setAdding(true)} />
          </div>
        ) : (
          <ul className="installed-apps-rows" aria-label={title}>
            {apps.map((app) => (
              <InstalledAppRow key={app.id} project={project} app={app} />
            ))}
          </ul>
        )}
      </Card>
      {adding && <AddInstalledAppDialog project={project} onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddButton({
  primary = false,
  onClick,
}: {
  readonly primary?: boolean;
  readonly onClick: () => void;
}): ReactNode {
  return (
    <Button
      variant={primary ? "primary" : "secondary"}
      size={primary ? "md" : "sm"}
      iconLeft={<Icon name="plus" size={14} />}
      onClick={onClick}
    >
      {ADD_AN_INSTALLED_APP}
    </Button>
  );
}

/** Read again: every app's status that has a command, each app's own refusal left to its page. */
function ReadEveryAppAgain({
  apps,
  reading,
}: {
  readonly apps: readonly InstalledAppSummary[];
  readonly reading: boolean;
}): ReactNode {
  const queryClient = useQueryClient();
  const readable = apps.filter(({ operationsWithCommand }) =>
    operationsWithCommand.includes("status"),
  );
  const heldByFireAlarm = useHeldByFireAlarm();
  const held = readable.length === 0 ? "No app here has a Status command yet." : heldByFireAlarm;
  const again = useMutation({
    mutationFn: () =>
      Promise.allSettled(readable.map(({ id }) => readInstalledApp(id, "status", false))),
    onSettled: () => queryClient.invalidateQueries({ queryKey: INSTALLED_APPS }),
  });
  return (
    <Button
      variant="ghost"
      size="sm"
      iconLeft={<Icon name="refresh-cw" size={14} />}
      loading={again.isPending || reading}
      disabled={held !== undefined}
      title={held}
      onClick={() => again.mutate()}
    >
      {READ_AGAIN}
    </Button>
  );
}

function InstalledAppRow({
  project,
  app,
}: {
  readonly project: Project;
  readonly app: InstalledAppSummary;
}): ReactNode {
  const { server } = app;
  const keyWaits = server.state === "host-key-changed" || server.state === "host-key-not-confirmed";
  return (
    <li>
      <Link
        to="/projects/$projectId/installed-apps/$installedAppId"
        params={{ projectId: project.id, installedAppId: app.id }}
        className="installed-apps-row"
      >
        <span className="installed-apps-name">
          {app.name}
          <InstalledAppMarkBadge mark={app.mark} />
          <FullAccessBadge app={app} />
        </span>
        <span className="installed-apps-cell">
          {server.name}
          <small className={server.state === "reachable" ? undefined : "is-bad"}>
            {SERVER_STATE_BADGES[server.state].label}
          </small>
        </span>
        <span className="installed-apps-cell">
          <InstalledAppHealthMark
            health={
              server.state === "reachable" ? (app.status?.health ?? "not-known") : "not-known"
            }
          />
          <small>{readingWords(app)}</small>
          {server.state === "reachable" && app.statusFailure && (
            <small className="is-bad">{app.statusFailure.reason}</small>
          )}
        </span>
        <span className="installed-apps-cell">
          Agents: {levelName(app.permissions)}
          <small>{keyWaits ? "Held until you confirm the key" : agentsReachWords(app)}</small>
          <ReachedWithFullAccess app={app} />
        </span>
        <Icon name="chevron-right" size={16} />
      </Link>
    </li>
  );
}
