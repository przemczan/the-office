import { useQuery } from "@tanstack/react-query";
import type { Experiment, Project } from "@the-office/contracts";
import { Button, Dialog, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import {
  changeExperiment,
  createExperiment,
  experimentQueries,
  removeFinalCheck,
  saveFinalCheck,
  startExperiment,
  useExperimentChange,
} from "../../api/experiments.ts";
import { dutyQueries } from "../../api/people.ts";
import { projectQueries } from "../../api/projects.ts";
import { useProjectFilter } from "../../shell/project-filter/use-project-filter.ts";
import { useToast } from "../../shell/toasts.tsx";
import { WindowPart } from "../../shell/window-part.tsx";
import {
  changedSetup,
  errorsOf,
  experimentDraftOf,
  inProject,
  newExperimentDraft,
  readDraft,
  sameFinalCheck,
  type ExperimentDraft,
  type FieldErrors,
  type ReadDraft,
} from "./experiment-draft.ts";
import { ExperimentReasons } from "./experiment-reasons.tsx";
import { FinalCheckFields } from "./experiment-final-check-fields.tsx";
import { ExperimentRunsOnFields } from "./experiment-runs-on-fields.tsx";
import {
  BudgetFields,
  ChecksFields,
  ScoreFields,
  WhatMayChangeFields,
  WhatToImproveFields,
} from "./experiment-setup-fields.tsx";
import {
  experimentReasons,
  experimentRefusalOf,
  SAVED_AS_A_DRAFT,
  STARTED,
} from "./experiment-words.ts";
import { firstProjectsFor } from "./roadmap-words.ts";

/** New Experiment, in the Project the filter shows when it is one, made by who holds Implements. */
export function NewExperimentWindow({
  onSaved,
  onClose,
}: {
  readonly onSaved: (saved: Experiment) => void;
  readonly onClose: () => void;
}): ReactNode {
  const { filter } = useProjectFilter();
  const projects = useQuery(projectQueries.list()).data;
  const duties = useQuery(dutyQueries.list());
  // It waits for what it is filled in with first.
  if (projects === undefined || duties.isPending) return null;
  const shown = firstProjectsFor(
    filter,
    projects.map(({ id }) => id),
  );
  const holder = duties.data?.find(({ key }) => key === "implements")?.holder;
  return (
    <ExperimentSetupWindow
      projects={projects}
      start={newExperimentDraft(
        shown.length === 1 ? (shown[0] ?? "") : "",
        holder?.roleKey ?? null,
      )}
      onSaved={onSaved}
      onClose={onClose}
    />
  );
}

/** Change the set-up of a Draft. */
export function ChangeSetupWindow({
  experiment,
  onClose,
}: {
  readonly experiment: Experiment;
  readonly onClose: () => void;
}): ReactNode {
  const projects = useQuery(projectQueries.list()).data;
  const finalCheck = useQuery(experimentQueries.finalCheck(experiment.id));
  if (projects === undefined || finalCheck.isPending) return null;
  return (
    <ExperimentSetupWindow
      projects={projects}
      experiment={experiment}
      start={experimentDraftOf(experiment, finalCheck.data?.finalCheck ?? null)}
      finalCheckUnread={finalCheck.data ? undefined : finalCheck.error}
      onSaved={onClose}
      onClose={onClose}
    />
  );
}

/** What is saved so far, and the draft that says the same. */
interface Saved {
  readonly experiment: Experiment | undefined;
  readonly draft: ExperimentDraft;
}

/** The set-up in one window of parts (spec screens/experiments.md, "Windows"). */
function ExperimentSetupWindow({
  projects,
  experiment,
  start,
  finalCheckUnread = null,
  onSaved,
  onClose,
}: {
  readonly projects: readonly Project[];
  /** Undefined for a new one. */
  readonly experiment?: Experiment;
  readonly start: ExperimentDraft;
  /** Why its final check couldn't be read, so it is left as it is. */
  readonly finalCheckUnread?: Error | null | undefined;
  readonly onSaved: (saved: Experiment) => void;
  readonly onClose: () => void;
}): ReactNode {
  const [saved, setSaved] = useState<Saved>({ experiment, draft: start });
  const [draft, setDraft] = useState(saved.draft);
  const [unread, setUnread] = useState<FieldErrors>({});
  const showToast = useToast();
  const savingSetup = useExperimentChange(({ setup }: ReadDraft) =>
    saveSetup(saved, draft.projectId, setup),
  );
  const savingFinalCheck = useExperimentChange(saveFinalCheckOf);
  const starting = useExperimentChange(startExperiment);
  const [thenStarts, setThenStarts] = useState(false);
  const change = (fields: Partial<ExperimentDraft>): void =>
    setDraft((current) => ({ ...current, ...fields }));
  const project = projects.find(({ id }) => id === draft.projectId);

  const save = ({ thenStart }: { readonly thenStart: boolean }): void => {
    setThenStarts(thenStart);
    savingSetup.reset();
    savingFinalCheck.reset();
    starting.reset();
    const answer = readDraft(draft);
    setUnread("errors" in answer ? answer.errors : {});
    if ("errors" in answer) return;
    const { read } = answer;
    const allSaved = (experimentSaved: Experiment): void => {
      // When its start is refused, the window goes on from this Draft with nothing left to save.
      setSaved({ experiment: experimentSaved, draft });
      if (!thenStart) {
        showToast(SAVED_AS_A_DRAFT);
        return onSaved(experimentSaved);
      }
      starting.mutate(experimentSaved.id, {
        onSuccess: (started) => {
          showToast(STARTED);
          onSaved(started);
        },
      });
    };
    savingSetup.mutate(read, {
      onSuccess: (experimentSaved) => {
        if (sameFinalCheck(saved.draft, read.finalCheck)) return allSaved(experimentSaved);
        // The final check is saved apart: when it is refused, the window goes on from this Draft.
        setSaved({
          experiment: experimentSaved,
          draft: { ...draft, finalCheck: saved.draft.finalCheck },
        });
        savingFinalCheck.mutate(
          { experimentId: experimentSaved.id, finalCheck: read.finalCheck },
          { onSuccess: () => allSaved(experimentSaved) },
        );
      },
    });
  };
  const saving = savingSetup.isPending || savingFinalCheck.isPending || starting.isPending;

  const errors: FieldErrors = {
    ...errorsOf(experimentRefusalOf(savingSetup.error ?? starting.error)?.problems ?? []),
    ...unread,
  };
  const fields = { draft, change, errors, project };
  const title = saved.experiment ? "Change the set-up" : "New Experiment";
  return (
    <Dialog
      size="large"
      keepsHeight
      title={title}
      unsavedChanges={draft !== saved.draft}
      onClose={onClose}
      aboveBar={
        <SetupRefusal
          unread={Object.values(unread).filter((reason) => reason !== undefined)}
          setupError={savingSetup.error}
          finalCheckError={savingFinalCheck.error}
          startError={starting.error}
        />
      }
      actions={
        <>
          <Button
            variant="secondary"
            loading={saving && !thenStarts}
            disabled={saving}
            onClick={() => save({ thenStart: false })}
          >
            Save as Draft
          </Button>
          <Button
            iconLeft={<Icon name="play" size={14} />}
            loading={saving && thenStarts}
            disabled={saving}
            onClick={() => save({ thenStart: true })}
          >
            Save and start
          </Button>
        </>
      }
    >
      <form
        aria-label={title}
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving) save({ thenStart: false });
        }}
      >
        <WindowPart name="What to improve" note="The Agent reads the goal, word for word.">
          <WhatToImproveFields
            {...fields}
            projects={projects}
            projectFixed={saved.experiment !== undefined}
            onProject={(chosen) => setDraft((current) => inProject(current, chosen))}
          />
        </WindowPart>
        <WindowPart name="The score" note="What says a try is better.">
          <ScoreFields {...fields} />
        </WindowPart>
        <WindowPart name="Checks" note="What a try mustn't make worse. Held against the start.">
          <ChecksFields {...fields} />
        </WindowPart>
        <WindowPart name="What may change" note="The Office holds the Agent to it.">
          <WhatMayChangeFields {...fields} />
        </WindowPart>
        <WindowPart name="Budget" note="How long it may go on.">
          <BudgetFields {...fields} />
        </WindowPart>
        <WindowPart name="Final check" note="Whether the best tries hold up on something new.">
          <FinalCheckFields {...fields} unreadError={finalCheckUnread} />
        </WindowPart>
        <WindowPart
          name="Who runs the tries"
          note="And how much of the engine they may use. It waits while the engine's use, by everyone, is past either. It also waits whenever a Task needs the desk, so no Task ever waits for it."
        >
          {project ? (
            <ExperimentRunsOnFields
              projectId={project.id}
              runsOn={draft}
              errors={{
                ...(errors["roleKey"] !== undefined && { roleKey: errors["roleKey"] }),
                ...(errors["engineId"] !== undefined && { engineId: errors["engineId"] }),
              }}
              onChange={change}
            />
          ) : (
            <p className="dialog-text">Choose a Project first.</p>
          )}
        </WindowPart>
      </form>
    </Dialog>
  );
}

/** Only what changed is sent; of a new one all, but its person while it is who holds Implements. */
async function saveSetup(
  { experiment, draft }: Saved,
  projectId: string,
  setup: ReadDraft["setup"],
): Promise<Experiment> {
  if (!experiment) {
    const { roleKey, ...rest } = setup;
    return createExperiment(projectId, roleKey === draft.roleKey ? rest : setup);
  }
  const changed = changedSetup(draft, setup);
  return Object.keys(changed).length === 0 ? experiment : changeExperiment(experiment.id, changed);
}

async function saveFinalCheckOf({
  experimentId,
  finalCheck,
}: {
  readonly experimentId: string;
  readonly finalCheck: ReadDraft["finalCheck"];
}): Promise<void> {
  if (finalCheck) await saveFinalCheck({ experimentId, finalCheck });
  else await removeFinalCheck(experimentId);
}

function SetupRefusal({
  unread,
  setupError,
  finalCheckError,
  startError,
}: {
  readonly unread: readonly string[];
  readonly setupError: Error | null;
  readonly finalCheckError: Error | null;
  readonly startError: Error | null;
}): ReactNode {
  const reasons = setupError ? experimentReasons(setupError) : unread;
  if (reasons.length === 0 && !finalCheckError && !startError) return undefined;
  return (
    <div className="window-refusal">
      {reasons.length > 0 && (
        <ExperimentReasons title="The Experiment wasn't saved" reasons={reasons} />
      )}
      {finalCheckError && (
        <div data-private>
          <ExperimentReasons
            title="The set-up is saved, but its final check wasn't"
            reasons={experimentReasons(finalCheckError)}
          />
        </div>
      )}
      {startError && (
        <ExperimentReasons
          title="The Experiment wasn't started"
          reasons={experimentReasons(startError)}
        />
      )}
    </div>
  );
}
