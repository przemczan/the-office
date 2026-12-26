import { useQuery } from "@tanstack/react-query";
import type { ShelfToolRowProjects } from "@the-office/contracts";
import { CheckboxList, Icon, Input } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import { ProjectChip } from "../../shell/project-chip.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { takesOfficeWide, type PickTarget } from "./row-projects.ts";

/** How many Projects show without a search over them. */
const SHOWN_WITHOUT_SEARCH = 10;
const FIND_A_PROJECT = "Find a Project";

/** Picking the Projects of a row, or of all rows (spec screens/tool-shelf.md, "Picking"). */
export function ProjectsPicker({
  target,
  value,
  disabled = false,
  onChange,
}: {
  readonly target: PickTarget;
  readonly value: ShelfToolRowProjects;
  readonly disabled?: boolean;
  readonly onChange: (picked: ShelfToolRowProjects) => void;
}): ReactNode {
  const { data: projects, error } = useQuery(projectQueries.list());
  const [search, setSearch] = useState("");
  // Kept while Every Project is ticked, so unticking it brings them back.
  const [ticked, setTicked] = useState<readonly string[]>(value.projects ?? []);
  const every = value.projects === null;
  const ids = projects?.map(({ id }) => id) ?? [];
  // One no longer in The Office still shows, by its id, so what is picked never hides.
  const offered = [...ids, ...ticked.filter((id) => !ids.includes(id))];
  const sought = search.trim().toLowerCase();
  const found = offered.filter((id) =>
    (projects?.find((project) => project.id === id)?.name ?? id).toLowerCase().includes(sought),
  );
  const officeWideRows = target.rows.filter(takesOfficeWide);

  const tick = (values: readonly string[]): void => {
    // The list tells only of the Projects found, and the others stay as they are.
    const picked = offered.filter((id) => (found.includes(id) ? values : ticked).includes(id));
    setTicked(picked);
    onChange({ ...value, projects: [...picked] });
  };
  return (
    <div className="dialog-stack">
      {target.allRows && (
        <p className="dialog-text">
          The same Projects on {rowsWords(target.rows.length)}. You can change each after.
        </p>
      )}
      <CheckboxList
        label="Every Project"
        disabled={disabled}
        options={[
          {
            value: "every",
            label: "Every Project",
            aside: <small className="tool-pick-hint">and those added later</small>,
          },
        ]}
        values={every ? ["every"] : []}
        onChange={(values) =>
          onChange({ ...value, projects: values.length > 0 ? null : [...ticked] })
        }
      />
      {error && <RefusalAlert title="The Projects can't be read" error={error} />}
      {offered.length > SHOWN_WITHOUT_SEARCH && (
        <Input
          type="search"
          aria-label={FIND_A_PROJECT}
          placeholder={FIND_A_PROJECT}
          iconLeft={<Icon name="search" size={14} />}
          value={search}
          disabled={disabled || every}
          onChange={(event) => setSearch(event.target.value)}
        />
      )}
      {offered.length > 0 && (
        <div className="tool-pick-projects">
          <CheckboxList
            label="Projects"
            disabled={disabled || every}
            options={found.map((id) => ({
              value: id,
              label: <ProjectChip projectId={id} projects={projects} />,
            }))}
            values={every ? found : ticked}
            onChange={tick}
          />
          {found.length === 0 && <p className="tool-hint">No Project has this in its name.</p>}
        </div>
      )}
      {officeWideRows.length > 0 && (
        <div className="tool-pick-office-wide">
          <CheckboxList
            label="Office-wide"
            disabled={disabled}
            options={[
              {
                value: "office-wide",
                label: "Office-wide",
                aside: <small className="tool-pick-hint">{officeWideHint(target)}</small>,
              },
            ]}
            values={value.officeWide ? ["office-wide"] : []}
            onChange={(values) => onChange({ ...value, officeWide: values.length > 0 })}
          />
        </div>
      )}
    </div>
  );
}

function officeWideHint({ rows, allRows }: PickTarget): string {
  if (allRows) return `on ${rowsWords(rows.filter(takesOfficeWide).length)} that can have it`;
  return rows.some(({ key }) => key === "read-stats")
    ? "the whole Office's figures"
    : "what is in no Project";
}

function rowsWords(count: number): string {
  return count === 1 ? "1 row" : `${count} rows`;
}
