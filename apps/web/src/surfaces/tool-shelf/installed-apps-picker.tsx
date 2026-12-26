import { useQuery } from "@tanstack/react-query";
import type { ServerInstalledApp, ShelfToolAccessKey } from "@the-office/contracts";
import { CheckboxList, Icon, Input } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { installedAppQueries } from "../../api/installed-apps.ts";
import { InstalledAppMarkBadge } from "../../shell/installed-apps/installed-app-parts.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { closedToAgentsWords } from "./row-installed-apps.ts";

/** How many apps show without a search over them. */
const SHOWN_WITHOUT_SEARCH = 10;
const FIND_AN_APP = "Find an Installed app";

/** Picking the Installed apps of a row (spec screens/tool-shelf.md, "Picking"). */
export function InstalledAppsPicker({
  row,
  value,
  disabled = false,
  onChange,
}: {
  readonly row: ShelfToolAccessKey;
  readonly value: readonly string[];
  readonly disabled?: boolean;
  readonly onChange: (picked: readonly string[]) => void;
}): ReactNode {
  const { data: apps, error } = useQuery(installedAppQueries.everywhere());
  const [search, setSearch] = useState("");
  if (error && !apps)
    return <RefusalAlert title="The Installed apps can't be read" error={error} />;
  if (!apps) return null;
  if (apps.length === 0) {
    return (
      <p className="dialog-text">
        No Installed app yet. Add one on a Project's page, under Installed apps.
      </p>
    );
  }
  const sought = search.trim().toLowerCase();
  const found = apps.filter(({ name, projectName, server }) =>
    [name, projectName, server.name].some((each) => each.toLowerCase().includes(sought)),
  );
  const tick = (values: readonly string[]): void => {
    // The list tells only of the apps found, and the others stay as they are.
    const picked = apps.filter((app) => (found.includes(app) ? values : value).includes(app.id));
    onChange(picked.map(({ id }) => id));
  };
  return (
    <div className="dialog-stack">
      <p className="dialog-text">An app you add later isn't picked by itself.</p>
      {apps.length > SHOWN_WITHOUT_SEARCH && (
        <Input
          type="search"
          aria-label={FIND_AN_APP}
          placeholder={FIND_AN_APP}
          iconLeft={<Icon name="search" size={14} />}
          value={search}
          disabled={disabled}
          onChange={(event) => setSearch(event.target.value)}
        />
      )}
      <div className="tool-pick-list">
        <CheckboxList
          label="Installed apps"
          disabled={disabled}
          options={found.map((app) => ({
            value: app.id,
            label: <AppLine app={app} closedToAgents={closedToAgentsWords(row, app)} />,
            aside: <InstalledAppMarkBadge mark={app.mark} />,
          }))}
          values={value}
          onChange={tick}
        />
        {found.length === 0 && (
          <p className="tool-hint">No Installed app, Project or Server has this in its name.</p>
        )}
      </div>
    </div>
  );
}

function AppLine({
  app: { name, projectName, server },
  closedToAgents,
}: {
  readonly app: ServerInstalledApp;
  readonly closedToAgents: string | undefined;
}): ReactNode {
  return (
    <span className="tool-pick-app">
      <span>{name}</span>
      <small>
        {projectName} · on {server.name}
      </small>
      {closedToAgents !== undefined && (
        <small className="tool-pick-app-closed">{closedToAgents}</small>
      )}
    </span>
  );
}
