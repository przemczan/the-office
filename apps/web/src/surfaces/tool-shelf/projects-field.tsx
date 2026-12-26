import { useQuery } from "@tanstack/react-query";
import { CheckboxList, RadioList } from "@the-office/ui";
import { useId, type ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import { ProjectChip } from "../../shell/project-chip.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";

/** The Projects picked, none while the user hasn't picked one yet, or every one with null. */
export type PickedProjects = readonly string[] | null;

/** In which Projects a tool reads, creates and is told of what happens (spec 2.19, "The access list"). */
export function ProjectsField({
  value,
  noneWords,
  onChange,
}: {
  readonly value: PickedProjects;
  /** What holds while none is picked, after "Pick at least one Project." */
  readonly noneWords?: string;
  readonly onChange: (picked: PickedProjects) => void;
}): ReactNode {
  const name = useId();
  const { data: projects, error } = useQuery(projectQueries.list());
  const ids = projects?.map(({ id }) => id) ?? [];
  // One no longer in The Office still shows, by its id, so what is picked never hides.
  const offered = [...ids, ...(value ?? []).filter((id) => !ids.includes(id))];
  return (
    <div className="tool-projects">
      <b>In which Projects</b>
      <RadioList
        label="In which Projects"
        name={name}
        value={value === null ? "every" : "picked"}
        onChange={(chosen) => onChange(chosen === "every" ? null : [])}
        options={[
          { value: "every", label: "Every Project" },
          {
            value: "picked",
            label: "The ones you pick",
            detail: (
              <>
                {error && <RefusalAlert title="The Projects can't be read" error={error} />}
                <CheckboxList
                  label="The Projects you pick"
                  options={offered.map((id) => ({
                    value: id,
                    label: <ProjectChip projectId={id} projects={projects} />,
                  }))}
                  values={value ?? []}
                  onChange={onChange}
                />
                {value?.length === 0 && (
                  <p className="tool-hint" role="status">
                    Pick at least one Project. {noneWords}
                  </p>
                )}
              </>
            ),
          },
        ]}
      />
      <p className="tool-hint">Narrows everything it reads, creates and is told of.</p>
    </div>
  );
}
