import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { InstalledApp, ShelfToolsReadingApp } from "@the-office/contracts";
import type { ReactNode } from "react";
import { shelfToolQueries } from "../../../api/shelf-tools.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { ToolMark } from "../../../shell/tool-mark.tsx";
import { ProjectBlock } from "../project-block.tsx";

type ToolReadingApp = ShelfToolsReadingApp["tools"][number];

/** The Shelf tools a user let read this app, each leading to where that is changed. */
export function ToolsReadingCard({ app }: { readonly app: Pick<InstalledApp, "id"> }): ReactNode {
  const { data, error } = useQuery(shelfToolQueries.readingInstalledApp(app.id));
  if (!data && !error) return null;
  return (
    <ProjectBlock icon="wrench" title="Tools that may read it">
      {!data ? (
        <RefusalAlert title="The tools can't be read" error={error} />
      ) : data.tools.length === 0 ? (
        <p className="project-block-text">None. You pick it for a tool on the tool's Access tab.</p>
      ) : (
        <ul className="installed-app-tools">
          {data.tools.map((tool) => (
            <li key={tool.id}>
              <ToolMark tool={tool} size="chip" />
              <Link to="/tools/$toolId/access" params={{ toolId: tool.id }}>
                {tool.name}
              </Link>
              <small>{readsWords(tool)}</small>
            </li>
          ))}
        </ul>
      )}
    </ProjectBlock>
  );
}

function readsWords({ status, logs, state }: ToolReadingApp): string {
  const reads = status && logs ? "Status and logs" : status ? "Status" : "Logs";
  return state === "switched-off" ? `${reads} · switched off` : reads;
}
