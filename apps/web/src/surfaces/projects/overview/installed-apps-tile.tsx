import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Project } from "@the-office/contracts";
import type { ReactNode } from "react";
import { installedAppQueries } from "../../../api/installed-apps.ts";
import {
  FullAccessBadge,
  InstalledAppHealthNow,
  InstalledAppMarkBadge,
  ReachedWithFullAccess,
} from "../../../shell/installed-apps/installed-app-parts.tsx";
import { readingWords } from "../../../shell/installed-apps/installed-app-words.ts";
import { OverviewTile, TileEmpty } from "./overview-tile.tsx";

/**
 * The Project's Installed apps, each with its last reading. It has nothing read itself, so opening
 * a Project never signs in to a Server.
 */
export function InstalledAppsTile({ project }: { readonly project: Project }): ReactNode {
  const listed = useQuery(installedAppQueries.ofProject(project.id));
  const toSection = (children: string, className?: string): ReactNode => (
    <Link
      to="/projects/$projectId/installed-apps"
      params={{ projectId: project.id }}
      className={className}
    >
      {children}
    </Link>
  );
  return (
    <OverviewTile
      icon="server"
      title="Installed apps"
      link={toSection("All Installed apps", "project-block-link")}
      readings={[listed]}
    >
      {() => {
        const apps = listed.data?.apps ?? [];
        if (apps.length === 0) {
          return (
            <TileEmpty>No Installed app yet. {toSection("Add one under Installed apps")}</TileEmpty>
          );
        }
        return (
          <ul className="project-overview-list" aria-label={`${project.name}'s Installed apps`}>
            {apps.map((app) => (
              <li key={app.id}>
                <span className="project-overview-row">
                  <Link
                    to="/projects/$projectId/installed-apps/$installedAppId"
                    params={{ projectId: project.id, installedAppId: app.id }}
                    className="project-overview-name"
                  >
                    {app.name}
                  </Link>
                  <InstalledAppMarkBadge mark={app.mark} />
                  <FullAccessBadge app={app} />
                  <InstalledAppHealthNow app={app} />
                </span>
                <span className="project-overview-age">{readingWords(app)}</span>
                <ReachedWithFullAccess app={app} />
              </li>
            ))}
          </ul>
        );
      }}
    </OverviewTile>
  );
}
