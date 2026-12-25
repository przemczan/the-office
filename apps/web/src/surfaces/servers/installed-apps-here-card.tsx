import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Server } from "@the-office/contracts";
import { Card } from "@the-office/ui";
import type { ReactNode } from "react";
import { installedAppQueries } from "../../api/installed-apps.ts";
import { projectQueries } from "../../api/projects.ts";
import {
  FullAccessBadge,
  InstalledAppHealthNow,
  InstalledAppMarkBadge,
  ReachedWithFullAccess,
} from "../../shell/installed-apps/installed-app-parts.tsx";
import { readingWords } from "../../shell/installed-apps/installed-app-words.ts";
import { useAppsOnServer } from "../../shell/installed-apps/use-apps-on-server.ts";
import { AskAboutServerButton, mentionOfInstalledApp } from "../../shell/ask-about-server.tsx";
import { ProjectMark } from "../../shell/project-mark.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { CardTitle } from "../../shell/card-parts.tsx";
import { NO_INSTALLED_APP_HERE } from "./server-words.ts";

/** "Installed apps here": the apps on an open Server, each opening on its Project's page. */
export function InstalledAppsHereCard({ server }: { readonly server: Server }): ReactNode {
  const { error } = useQuery(installedAppQueries.everywhere());
  const apps = useAppsOnServer(server.id);
  const projects = useQuery(projectQueries.list()).data;
  return (
    <Card title={<CardTitle icon="layout-grid">Installed apps here</CardTitle>}>
      {error && <RefusalAlert title="The Installed apps can't be read" error={error} />}
      {apps?.length === 0 && <p className="card-note">{NO_INSTALLED_APP_HERE}</p>}
      {apps !== undefined && apps.length > 0 && (
        <ul className="server-apps" aria-label="Installed apps here">
          {apps.map((app) => {
            const project = projects?.find(({ id }) => id === app.projectId);
            return (
              <li key={app.id}>
                {project && <ProjectMark project={project} />}
                <span className="server-app-name">
                  <Link
                    to="/projects/$projectId/installed-apps/$installedAppId"
                    params={{ projectId: app.projectId, installedAppId: app.id }}
                  >
                    {app.projectName}, {app.name}
                  </Link>
                  <InstalledAppMarkBadge mark={app.mark} />
                  <FullAccessBadge app={app} />
                </span>
                <InstalledAppHealthNow app={app} />
                <small>{readingWords(app)}</small>
                <ReachedWithFullAccess app={app} />
                <AskAboutServerButton inRow about={mentionOfInstalledApp(app)} />
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
