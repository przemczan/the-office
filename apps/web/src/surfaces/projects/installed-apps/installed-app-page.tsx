import { useQuery } from "@tanstack/react-query";
import {
  Link,
  Outlet,
  useMatchRoute,
  useNavigate,
  useParams,
  useSearch,
} from "@tanstack/react-router";
import type { InstalledApp, Project } from "@the-office/contracts";
import { Badge, Card, EmptyState, Icon, IconButton, Tabs } from "@the-office/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError } from "../../../api/api-client.ts";
import { installedAppQueries } from "../../../api/installed-apps.ts";
import { AskAboutServerButton, mentionOfInstalledApp } from "../../../shell/ask-about-server.tsx";
import { DutyUnheldNote } from "../../../shell/duty-unheld-note.tsx";
import {
  FullAccessBadge,
  InstalledAppHealthMark,
  InstalledAppMarkBadge,
} from "../../../shell/installed-apps/installed-app-parts.tsx";
import { usePageHeading } from "../../../shell/page-heading.tsx";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { SERVER_STATE_BADGES } from "../../../shell/server-words.ts";
import { momentWords } from "../../../shell/time.ts";
import { useOpenProject } from "../project-page.tsx";
import {
  ChangeInstalledAppDialog,
  RemoveInstalledAppDialog,
} from "./change-installed-app-dialogs.tsx";
import { ChangeButtons } from "./change-buttons.tsx";
import { InstalledAppNote, ReachedNotes } from "./installed-app-note.tsx";
import { OpenInstalledAppContext } from "./installed-app-context.ts";
import { RunWindow } from "./run-window.tsx";
import { installedAppsOf, needsSetup } from "./installed-app-words.ts";
import { useReadIfOld } from "./use-readings.ts";
import "./installed-apps.css";

const TABS = [
  { to: "/projects/$projectId/installed-apps/$installedAppId", label: "Overview" },
  { to: "/projects/$projectId/installed-apps/$installedAppId/logs", label: "Logs" },
  { to: "/projects/$projectId/installed-apps/$installedAppId/record", label: "Record" },
  { to: "/projects/$projectId/installed-apps/$installedAppId/commands", label: "Commands" },
  { to: "/projects/$projectId/installed-apps/$installedAppId/notes", label: "Notes" },
  { to: "/projects/$projectId/installed-apps/$installedAppId/permissions", label: "Permissions" },
  { to: "/projects/$projectId/installed-apps/$installedAppId/server-setup", label: "Server setup" },
] as const;

/**
 * An open Installed app (spec screens/project-page.md, "An Installed app"): its head, one note at
 * most, then the open tab, each tab an address. `?run=<id>` opens a run over any of them.
 */
export function InstalledAppPage(): ReactNode {
  const project = useOpenProject();
  const { installedAppId } = useParams({
    from: "/projects/$projectId/installed-apps/$installedAppId",
  });
  const read = useQuery(installedAppQueries.one(installedAppId));
  const title = installedAppsOf(project.name);
  const app = read.data?.projectId === project.id ? read.data : undefined;
  usePageHeading({
    title: project.name,
    crumb: app?.name ?? "Installed apps",
    back: {
      label: title,
      to: "/projects/$projectId/installed-apps",
      params: { projectId: project.id },
    },
  });
  const gone =
    (read.error instanceof ApiError && read.error.status === 404) ||
    (read.data !== undefined && app === undefined);
  if (!gone && read.error && !read.data) {
    return <RefusalAlert title="The Installed app can't be read" error={read.error} />;
  }
  if (!gone && app === undefined) return null;
  return (
    <div className="installed-app">
      <Link
        className="installed-app-back"
        to="/projects/$projectId/installed-apps"
        params={{ projectId: project.id }}
      >
        <Icon name="chevron-left" size={14} />
        {title}
      </Link>
      {gone || app === undefined ? (
        <EmptyState icon="server-off" title={`${project.name} has no such Installed app.`} />
      ) : (
        <OpenInstalledApp key={app.id} project={project} app={app} />
      )}
    </div>
  );
}

function OpenInstalledApp({
  project,
  app,
}: {
  readonly project: Project;
  readonly app: InstalledApp;
}): ReactNode {
  useReadIfOld([app.id], "status");
  return (
    <OpenInstalledAppContext value={app}>
      <InstalledAppHead project={project} app={app} />
      <DutyUnheldNote duty="looks-after-servers" />
      <InstalledAppNote app={app} />
      <ReachedNotes app={app} />
      <InstalledAppTabs app={app} />
      <Outlet />
      <OpenRun app={app} />
    </OpenInstalledAppContext>
  );
}

function InstalledAppHead({
  project,
  app,
}: {
  readonly project: Project;
  readonly app: InstalledApp;
}): ReactNode {
  const [open, setOpen] = useState<"change" | "remove">();
  const { server, setup, status } = app;
  const { tone, label } = SERVER_STATE_BADGES[server.state];
  return (
    <Card>
      <header className="installed-app-head">
        <div className="installed-app-head-words">
          <div className="installed-app-head-title">
            <h3>{app.name}</h3>
            <InstalledAppMarkBadge mark={app.mark} />
            <FullAccessBadge app={app} />
            {setup.state === "out-of-date" && (
              <Badge size="sm" tone="warning">
                Setup out of date
              </Badge>
            )}
          </div>
          <div className="installed-app-facts">
            <span>
              On{" "}
              <Link to="/servers/$serverId" params={{ serverId: server.id }}>
                {server.name}
              </Link>
            </span>
            {server.state === "reachable" ? (
              <span>{label}</span>
            ) : (
              <Badge size="sm" tone={tone}>
                {label}
              </Badge>
            )}
            {status === null ? (
              <span>{setup.state === "not-set-up" ? "Not set up" : "Status not read yet"}</span>
            ) : (
              <>
                <span>
                  Version <b>{status.version ?? "not known"}</b>
                </span>
                {server.state === "reachable" && <InstalledAppHealthMark health={status.health} />}
                <small>Read {momentWords(status.readAt)}</small>
              </>
            )}
          </div>
        </div>
        <div className="installed-app-ask">
          <AskAboutServerButton about={mentionOfInstalledApp(app)} />
        </div>
        <ChangeButtons app={app} />
        <div className="installed-app-head-tools">
          <IconButton
            icon={<Icon name="pencil" size={15} />}
            label={`Change ${app.name}`}
            onClick={() => setOpen("change")}
          />
          <IconButton
            icon={<Icon name="trash-2" size={15} />}
            label={`Remove ${app.name}`}
            onClick={() => setOpen("remove")}
          />
        </div>
      </header>
      {open === "change" && (
        <ChangeInstalledAppDialog app={app} onClose={() => setOpen(undefined)} />
      )}
      {open === "remove" && (
        <RemoveInstalledAppDialog project={project} app={app} onClose={() => setOpen(undefined)} />
      )}
    </Card>
  );
}

/** The app's tabs; on a narrow pane they scroll sideways, the open one brought into view. */
function InstalledAppTabs({ app }: { readonly app: InstalledApp }): ReactNode {
  const navigate = useNavigate();
  const matchRoute = useMatchRoute();
  const params = { projectId: app.projectId, installedAppId: app.id };
  const open = TABS.find(({ to }) => matchRoute({ to, params }) !== false) ?? TABS[0];
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = row.current?.querySelector<HTMLElement>('[role="tablist"]');
    const tab = list?.querySelectorAll<HTMLElement>('[role="tab"]')[TABS.indexOf(open)];
    if (!list || !tab) return;
    // Only the row moves: scrollIntoView would scroll the page too.
    const before = tab.getBoundingClientRect().left - list.getBoundingClientRect().left;
    list.scrollLeft += before - (list.clientWidth - tab.offsetWidth) / 2;
  }, [open]);
  return (
    <div ref={row} className="installed-app-tabs" role="group" aria-label={app.name}>
      <Tabs
        tabs={TABS.map(({ to, label }) => ({
          value: to,
          label:
            label === "Server setup" && needsSetup(app) ? (
              <span className="installed-app-tab-marked">
                {label}
                <span
                  className="installed-app-tab-dot"
                  role="img"
                  aria-label="Run the setup on the Server"
                />
              </span>
            ) : (
              label
            ),
        }))}
        value={open.to}
        onChange={(value) => {
          const picked = TABS.find(({ to }) => to === value);
          if (picked !== undefined && picked !== open) void navigate({ to: picked.to, params });
        }}
      />
    </div>
  );
}

function OpenRun({ app }: { readonly app: InstalledApp }): ReactNode {
  const { run } = useSearch({ from: "/projects/$projectId/installed-apps/$installedAppId" });
  const navigate = useNavigate();
  if (run === undefined) return null;
  return (
    <RunWindow
      // Another run opened over this one, such as the update without a backup, starts afresh.
      key={run}
      app={app}
      runId={run}
      onClose={() => void navigate({ to: ".", search: {}, replace: true })}
    />
  );
}
