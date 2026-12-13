import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ROADMAP_GOAL_MAX_LENGTH,
  ROADMAP_NAME_MAX_LENGTH,
  type Project,
  type Roadmap,
  type RoadmapItemKind,
  type RoadmapProgress as Progress,
  type RoadmapSummary,
} from "@the-office/contracts";
import {
  Button,
  CheckboxList,
  Dialog,
  Field,
  Icon,
  Input,
  ProgressBar,
  Select,
  type MenuItem,
} from "@the-office/ui";
import { useId, useState, type ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import {
  addToRoadmap,
  roadmapQueries,
  takeOutOfRoadmap,
  useRoadmapHolding,
  useRoadmaps,
} from "../../api/roadmaps.ts";
import { ProjectMark } from "../../shell/project-mark.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import {
  addedToast,
  draftProblem,
  projectsChosenFirst,
  roadmapProgressWords,
  roadmapsToAddTo,
  takenOutToast,
  type RoadmapDraft,
} from "./roadmap-words.ts";
import type { WaitGraphNodeProps } from "./wait-graph.tsx";

/** The Roadmap chip: the route icon and its name, a link to its page. */
export function RoadmapChip({
  roadmap,
}: {
  readonly roadmap: Pick<RoadmapSummary, "id" | "name">;
}): ReactNode {
  return (
    <Link
      to="/work/roadmaps/$roadmapId"
      params={{ roadmapId: roadmap.id }}
      className="roadmap-chip"
      aria-label={`Roadmap ${roadmap.name}`}
    >
      <Icon name="route" size={12} />
      <span className="roadmap-chip-name">{roadmap.name}</span>
    </Link>
  );
}

/** The chip of the Roadmap the record is in, while it is in one. */
export function RecordRoadmapChip({ recordId }: { readonly recordId: string }): ReactNode {
  const roadmap = useRoadmapHolding(recordId);
  return roadmap ? <RoadmapChip roadmap={roadmap} /> : null;
}

/**
 * A link to an Idea on Work › Ideas or to an Initiative's page, carrying the element's own props,
 * such as a Diagram node's.
 */
export function RecordLink({
  kind,
  id,
  children,
  ...linkProps
}: {
  readonly kind: RoadmapItemKind;
  readonly id: string;
  readonly className: string;
  readonly children: ReactNode;
} & Partial<Omit<WaitGraphNodeProps, "className">>): ReactNode {
  return kind === "idea" ? (
    <Link to="/work/ideas" search={{ idea: id }} {...linkProps}>
      {children}
    </Link>
  ) : (
    <Link to="/work/initiatives/$initiativeId" params={{ initiativeId: id }} {...linkProps}>
      {children}
    </Link>
  );
}

/** A Roadmap's progress: a bar with its words, or "No item yet" alone. */
export function RoadmapProgressLine({
  progress,
  itemCount,
}: {
  readonly progress: Progress;
  readonly itemCount: number;
}): ReactNode {
  const words = roadmapProgressWords(progress, itemCount);
  return (
    <span className="roadmap-progress">
      {itemCount > 0 && (
        <ProgressBar
          value={progress.done}
          max={Math.max(progress.counted, 1)}
          tone="success"
          size="sm"
          valueLabel=""
        />
      )}
      <span className="roadmap-progress-words">{words}</span>
    </span>
  );
}

/**
 * New Roadmap and Edit's window (spec screens/roadmaps.md, "New Roadmap" and "Edit"): Name, Goal
 * and Projects, several, those chosen first; its button is disabled, saying why, until the draft
 * holds a name, a goal and a Project; a refusal shows in the service's words.
 */
export function RoadmapWindow({
  title,
  button,
  refusedTitle,
  start,
  saving,
  onSave,
  onClose,
}: {
  readonly title: string;
  readonly button: string;
  readonly refusedTitle: string;
  readonly start: RoadmapDraft;
  readonly saving: { readonly isPending: boolean; readonly error: Error | null };
  readonly onSave: (draft: RoadmapDraft) => void;
  readonly onClose: () => void;
}): ReactNode {
  const formId = useId();
  const [draft, setDraft] = useState<RoadmapDraft>(start);
  // The order the Projects are offered in is the one they opened with, so a tick never moves them.
  const [firstChosen] = useState(start.projectIds);
  const projects = useQuery(projectQueries.list()).data;
  const problem = draftProblem(draft);
  const changed =
    draft.name !== start.name ||
    draft.goal !== start.goal ||
    draft.projectIds.join() !== start.projectIds.join();
  return (
    <Dialog
      size="medium"
      title={title}
      unsavedChanges={changed}
      onClose={onClose}
      actions={
        <Button
          type="submit"
          form={formId}
          loading={saving.isPending}
          disabled={problem !== undefined}
          {...(problem !== undefined && { title: problem })}
        >
          {button}
        </Button>
      }
    >
      <form
        id={formId}
        className="dialog-stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (problem === undefined) {
            onSave({ ...draft, name: draft.name.trim(), goal: draft.goal.trim() });
          }
        }}
      >
        {saving.error && <RefusalAlert title={refusedTitle} error={saving.error} />}
        <Input
          label="Name"
          placeholder="NotHomeAlone v1"
          maxLength={ROADMAP_NAME_MAX_LENGTH}
          value={draft.name}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
        <Input
          label="Goal"
          placeholder="A family can use it daily"
          maxLength={ROADMAP_GOAL_MAX_LENGTH}
          value={draft.goal}
          onChange={(event) => setDraft({ ...draft, goal: event.target.value })}
        />
        <RoadmapProjectsField
          projects={projects}
          firstChosen={firstChosen}
          value={draft.projectIds}
          onChange={(projectIds) => setDraft({ ...draft, projectIds })}
        />
      </form>
    </Dialog>
  );
}

/** Projects, several: each Project offered as a tick with its mark, those chosen at first on top. */
function RoadmapProjectsField({
  projects,
  firstChosen,
  value,
  onChange,
}: {
  readonly projects: readonly Project[] | undefined;
  readonly firstChosen: readonly string[];
  readonly value: readonly string[];
  readonly onChange: (projectIds: readonly string[]) => void;
}): ReactNode {
  return (
    <Field label="Projects">
      {projects === undefined ? (
        <p className="task-quiet">Reading the Projects…</p>
      ) : projects.length === 0 ? (
        <p className="task-quiet">No Project yet: add one on Projects first.</p>
      ) : (
        <CheckboxList
          label="Projects"
          options={projectsChosenFirst(projects, firstChosen).map((project) => ({
            value: project.id,
            label: (
              <span className="roadmap-project-option">
                <ProjectMark project={project} />
                {project.name}
              </span>
            ),
          }))}
          values={value}
          onChange={onChange}
        />
      )}
    </Field>
  );
}

/** Sets a Roadmap's answer as its page and reads the list again, once an action answers it. */
export function useRoadmapAnswer(): (roadmap: Roadmap) => Promise<void> {
  const queryClient = useQueryClient();
  return async (roadmap) => {
    queryClient.setQueryData(roadmapQueries.one(roadmap.id).queryKey, roadmap);
    await queryClient.invalidateQueries({ queryKey: roadmapQueries.list().queryKey, exact: true });
  };
}

/** An Idea or an Initiative as its own page names it, for Add to a Roadmap and Take out. */
export interface RoadmapRecord {
  readonly id: string;
  /** An Idea's title or an Initiative's name. */
  readonly name: string;
  readonly kind: "idea" | "initiative";
}

/**
 * The More menu's Roadmap item of an Idea's card or an Initiative's page (spec screens/ideas.md,
 * "More menu"; screens/initiative-page.md, "Initiative menu"): Add to a Roadmap… while it is in
 * none, opening `dialog`, else Take out of the Roadmap at once.
 */
export function useRoadmapMenuItem(record: RoadmapRecord): {
  readonly item: MenuItem;
  readonly dialog: ReactNode;
} {
  const holding = useRoadmapHolding(record.id);
  const [adding, setAdding] = useState(false);
  const showToast = useToast();
  const answered = useRoadmapAnswer();
  const takingOut = useMutation({
    mutationFn: () => takeOutOfRoadmap(record.id),
    onSuccess: async (roadmap) => {
      showToast(takenOutToast(record.name, roadmap.name));
      await answered(roadmap);
    },
    onError: (error) => showToast(error.message),
  });
  if (holding) {
    return {
      item: {
        icon: <Icon name="route" size={14} />,
        label: "Take out of the Roadmap",
        disabled: takingOut.isPending,
        onSelect: () => takingOut.mutate(),
      },
      dialog: null,
    };
  }
  return {
    item: {
      icon: <Icon name="route" size={14} />,
      label: "Add to a Roadmap…",
      onSelect: () => setAdding(true),
    },
    dialog: adding && <AddToARoadmapDialog record={record} onClose={() => setAdding(false)} />,
  };
}

/**
 * "Add <name> to a Roadmap": a select of the Roadmaps not archived, labelled "Roadmap", and Add;
 * a refusal shows in the window in the service's words.
 */
export function AddToARoadmapDialog({
  record,
  onClose,
}: {
  readonly record: RoadmapRecord;
  readonly onClose: () => void;
}): ReactNode {
  const roadmaps = roadmapsToAddTo(useRoadmaps());
  const [chosen, setChosen] = useState("");
  const showToast = useToast();
  const answered = useRoadmapAnswer();
  const adding = useMutation({
    mutationFn: (roadmapId: string) => addToRoadmap(roadmapId, record.id),
    onSuccess: async (roadmap) => {
      showToast(addedToast(record.name, roadmap.name));
      onClose();
      await answered(roadmap);
    },
  });
  const chosenOne = roadmaps.find(({ id }) => id === chosen);
  return (
    <Dialog
      size="small"
      title={`Add ${record.name} to a Roadmap`}
      onClose={onClose}
      actions={
        <Button
          loading={adding.isPending}
          disabled={chosenOne === undefined}
          {...(chosenOne === undefined && { title: "Choose a Roadmap." })}
          onClick={() => {
            if (chosenOne !== undefined) adding.mutate(chosenOne.id);
          }}
        >
          Add
        </Button>
      }
    >
      <div className="dialog-stack">
        {adding.error && (
          <RefusalAlert
            title={`The ${record.kind === "idea" ? "Idea" : "Initiative"} can't be added`}
            error={adding.error}
          />
        )}
        {roadmaps.length === 0 ? (
          <p className="task-quiet">No Roadmap to add it to: make one on Work › Roadmaps first.</p>
        ) : (
          <Select
            label="Roadmap"
            placeholder="Choose a Roadmap"
            options={roadmaps.map(({ id, name }) => ({ value: id, label: name }))}
            value={chosen}
            onChange={setChosen}
          />
        )}
      </div>
    </Dialog>
  );
}
