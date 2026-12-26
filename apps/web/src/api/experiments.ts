import {
  queryOptions,
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from "@tanstack/react-query";
import {
  CHANGE_EXPERIMENT_ACTION,
  COPY_EXPERIMENT_ACTION,
  CREATE_EXPERIMENT_ACTION,
  CREATE_TASK_FROM_TRY_ACTION,
  experimentEngineSchema,
  experimentFinalCheckAnswerSchema,
  experimentMatchingFilesSchema,
  experimentRefusalSchema,
  experimentRunOutputSchema,
  experimentSchema,
  experimentsSchema,
  experimentTriesSchema,
  experimentTryChangesSchema,
  experimentTryDetailSchema,
  experimentTryTaskDraftSchema,
  experimentWebEventSchema,
  REMOVE_EXPERIMENT_ACTION,
  START_EXPERIMENT_ACTION,
  STOP_EXPERIMENT_ACTION,
  type Experiment,
  type ExperimentFinalCheck,
  type ExperimentFinalCheckAnswer,
  type ExperimentSetup,
  type ExperimentStopWay,
  type ExperimentTryChangesOf,
  type ExperimentTryTask,
  type ExperimentWebEvent,
} from "@the-office/contracts";
import { callOfficeAction, deleteFromApi, getFromApi, sendToApiRefusedAs } from "./api-client.ts";
import type { EventInvalidations } from "./event-stream-provider.tsx";
import { EXPERIMENT_TRIES, EXPERIMENT_TRY, EXPERIMENTS } from "./experiment-keys.ts";

function projectPath(projectId: string): `/${string}` {
  return `/projects/${encodeURIComponent(projectId)}/experiments`;
}

/** Every Experiment read alone. */
const EACH = [...EXPERIMENTS, "one"];

/** Every open try of the Experiment, whichever its number. */
function tryKey(experimentId: string): readonly unknown[] {
  return [...EXPERIMENT_TRY, experimentId];
}

function outputQuery(path: `/${string}`) {
  return queryOptions({
    queryKey: [...EXPERIMENTS, "run-output", path],
    queryFn: ({ signal }) => getFromApi(path, experimentRunOutputSchema, signal),
    staleTime: Infinity,
  });
}
export type ExperimentOutputQuery = ReturnType<typeof outputQuery>;

export const experimentQueries = {
  /** Every Project's Experiments, the one changed last first. */
  list: () =>
    queryOptions({
      queryKey: [...EXPERIMENTS, "list"],
      queryFn: ({ signal }) => getFromApi("/experiments", experimentsSchema, signal),
    }),
  /** One Experiment by its id; refused once it is removed. */
  one: (experimentId: string) =>
    queryOptions({
      queryKey: [...EACH, experimentId],
      queryFn: ({ signal }) => getFromApi(`/experiments/${experimentId}`, experimentSchema, signal),
    }),
  /** The hidden final check: its query is private, and whatever shows it is `data-private`. */
  finalCheck: (experimentId: string) =>
    queryOptions({
      queryKey: [...EXPERIMENTS, "final-check", experimentId],
      queryFn: ({ signal }) =>
        getFromApi(
          `/experiments/${experimentId}/final-check`,
          experimentFinalCheckAnswerSchema,
          signal,
        ),
      meta: { private: true },
    }),
  /** Its tries, as they came. */
  tries: (experimentId: string) =>
    queryOptions({
      queryKey: [...EXPERIMENT_TRIES, experimentId],
      queryFn: ({ signal }) =>
        getFromApi(`/experiments/${experimentId}/tries`, experimentTriesSchema, signal),
    }),
  /** One try by its number, with every run of its scoring. */
  oneTry: (experimentId: string, number: number) =>
    queryOptions({
      queryKey: [...tryKey(experimentId), number],
      queryFn: ({ signal }) =>
        getFromApi(
          `/experiments/${experimentId}/tries/${number}`,
          experimentTryDetailSchema,
          signal,
        ),
    }),
  /** What a try changed, alone or with every try kept before it: fixed once it is made. */
  tryChanges: (experimentId: string, number: number, of: ExperimentTryChangesOf) =>
    queryOptions({
      queryKey: [...EXPERIMENTS, "try-changes", experimentId, number, of],
      queryFn: ({ signal }) =>
        getFromApi(
          `/experiments/${experimentId}/tries/${number}/changes?of=${of}`,
          experimentTryChangesSchema,
          signal,
        ),
      staleTime: Infinity,
    }),
  /**
   * What the window Make a Task fills in and warns of, read anew each time it opens. Its key is
   * apart from the Experiments', as once the Task is made it is refused.
   */
  tryTaskDraft: (experimentId: string, number: number) =>
    queryOptions({
      queryKey: ["experiment-try-task-draft", experimentId, number],
      queryFn: ({ signal }) =>
        getFromApi(
          `/experiments/${experimentId}/tries/${number}/task-draft`,
          experimentTryTaskDraftSchema,
          signal,
        ),
      staleTime: Infinity,
      gcTime: 0,
    }),
  /** The end of what an ended run printed, at the start or in a try; it never changes. */
  runOutput: (experimentId: string, runId: string) =>
    outputQuery(`/experiments/${experimentId}/runs/${runId}/output`),
  /** The end of what the final check printed on one version, as private as the final check. */
  finalCheckOutput: (experimentId: string, runId: string) => ({
    ...outputQuery(`/experiments/${experimentId}/final-check/runs/${runId}/output`),
    meta: { private: true },
  }),
  /** The engine the tries would run on, with its use now; null for none chosen. */
  engine: (projectId: string, roleKey: string | null, engineId: string | null) =>
    queryOptions({
      queryKey: [...EXPERIMENTS, "engine", projectId, roleKey, engineId],
      queryFn: ({ signal }) => {
        const search = new URLSearchParams({
          ...(roleKey !== null && { roleKey }),
          ...(engineId !== null && { engineId }),
        });
        return getFromApi(
          `${projectPath(projectId)}/engine?${search.toString()}`,
          experimentEngineSchema,
          signal,
        );
      },
    }),
  /** How many files of the base branch each path or pattern matches now. */
  matchingFiles: (projectId: string, patterns: readonly string[]) =>
    queryOptions({
      queryKey: [...EXPERIMENTS, "matching-files", projectId, patterns],
      queryFn: ({ signal }) => {
        const search = new URLSearchParams({ patterns: JSON.stringify(patterns) });
        return getFromApi(
          `${projectPath(projectId)}/matching-files?${search.toString()}`,
          experimentMatchingFilesSchema,
          signal,
        );
      },
    }),
};

/** Sets up a Draft; what is left out takes its default. */
export function createExperiment(
  projectId: string,
  setup: Partial<ExperimentSetup> & Pick<ExperimentSetup, "title">,
): Promise<Experiment> {
  return callOfficeAction(
    CREATE_EXPERIMENT_ACTION,
    { ...setup, projectId },
    experimentRefusalSchema,
  );
}

/** Changes the fields given of a Draft; the others stay. */
export function changeExperiment(
  experimentId: string,
  setup: Partial<ExperimentSetup>,
): Promise<Experiment> {
  return callOfficeAction(
    CHANGE_EXPERIMENT_ACTION,
    { ...setup, experimentId },
    experimentRefusalSchema,
  );
}

/** A new Draft with its set-up, the final check included, as a user asks for it. */
export function copyExperiment(experimentId: string): Promise<Experiment> {
  return callOfficeAction(COPY_EXPERIMENT_ACTION, { experimentId }, experimentRefusalSchema);
}

/** Its start is scored in the background; refused, with every reason, for what can't work. */
export function startExperiment(experimentId: string): Promise<Experiment> {
  return callOfficeAction(START_EXPERIMENT_ACTION, { experimentId }, experimentRefusalSchema);
}

/** After its running try, which is finished and scored first, or now, which cuts that try off. */
export function stopExperiment({
  experimentId,
  way,
}: {
  readonly experimentId: string;
  readonly way: ExperimentStopWay;
}): Promise<Experiment> {
  return callOfficeAction(STOP_EXPERIMENT_ACTION, { experimentId, way }, experimentRefusalSchema);
}

/** A Task in Backlog whose branch starts with the try's change. */
export function createTaskFromTry(input: {
  readonly experimentId: string;
  readonly number: number;
  readonly title: string;
  readonly description: string;
}): Promise<ExperimentTryTask> {
  return callOfficeAction(CREATE_TASK_FROM_TRY_ACTION, input, experimentRefusalSchema);
}

/** Lets one its usage cap holds go on past it, until the cap next resets; the user's alone. */
export function goOnPastUsageCap(experimentId: string): Promise<Experiment> {
  return sendToApiRefusedAs(
    "POST",
    `/experiments/${experimentId}/past-usage-cap`,
    {},
    experimentSchema,
    experimentRefusalSchema,
  );
}

export function removeExperiment(experimentId: string): Promise<void> {
  return callOfficeAction(REMOVE_EXPERIMENT_ACTION, { experimentId });
}

export function saveFinalCheck({
  experimentId,
  finalCheck,
}: {
  readonly experimentId: string;
  readonly finalCheck: ExperimentFinalCheck;
}): Promise<ExperimentFinalCheckAnswer> {
  return sendToApiRefusedAs(
    "PUT",
    `/experiments/${experimentId}/final-check`,
    finalCheck,
    experimentFinalCheckAnswerSchema,
    experimentRefusalSchema,
  );
}

export function removeFinalCheck(experimentId: string): Promise<void> {
  return deleteFromApi(`/experiments/${experimentId}/final-check`);
}

/** Runs the final check of an ended Experiment, when it wasn't run or failed. */
export function runFinalCheck(experimentId: string): Promise<ExperimentFinalCheckAnswer> {
  return moveFinalCheck(experimentId, "run");
}

/** Stops the final check a user asked for; it then reads as not run. */
export function stopFinalCheck(experimentId: string): Promise<ExperimentFinalCheckAnswer> {
  return moveFinalCheck(experimentId, "stop");
}

function moveFinalCheck(
  experimentId: string,
  move: "run" | "stop",
): Promise<ExperimentFinalCheckAnswer> {
  return sendToApiRefusedAs(
    "POST",
    `/experiments/${experimentId}/final-check/${move}`,
    {},
    experimentFinalCheckAnswerSchema,
    experimentRefusalSchema,
  );
}

/** A change of the Experiments; it ends once they are read again, so the page never shows the old. */
export function useExperimentChange<Input, Result>(
  change: (input: Input) => Promise<Result>,
): UseMutationResult<Result, Error, Input> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: EXPERIMENTS }),
  });
}

export const experimentEventInvalidations: Readonly<
  Record<ExperimentWebEvent["type"], EventInvalidations[string]>
> = {
  "experiment.changed": (event) => {
    const parsed = experimentWebEventSchema.safeParse(event);
    if (!parsed.success) return [EXPERIMENTS];
    const { experimentId } = parsed.data;
    return [
      experimentQueries.list().queryKey,
      // A held Experiment names the one it waits for, so it changes with another's.
      EACH,
      experimentQueries.finalCheck(experimentId).queryKey,
      experimentQueries.tries(experimentId).queryKey,
      tryKey(experimentId),
    ];
  },
};
