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
  experimentEngineSchema,
  experimentFinalCheckAnswerSchema,
  experimentMatchingFilesSchema,
  experimentRefusalSchema,
  experimentRunOutputSchema,
  experimentSchema,
  experimentsSchema,
  experimentWebEventSchema,
  REMOVE_EXPERIMENT_ACTION,
  START_EXPERIMENT_ACTION,
  STOP_EXPERIMENT_ACTION,
  type Experiment,
  type ExperimentFinalCheck,
  type ExperimentFinalCheckAnswer,
  type ExperimentSetup,
  type ExperimentWebEvent,
} from "@the-office/contracts";
import { callOfficeAction, deleteFromApi, getFromApi, sendToApiRefusedAs } from "./api-client.ts";
import type { EventInvalidations } from "./event-stream-provider.tsx";
import { EXPERIMENTS } from "./experiment-keys.ts";

function projectPath(projectId: string): `/${string}` {
  return `/projects/${encodeURIComponent(projectId)}/experiments`;
}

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
      queryKey: [...EXPERIMENTS, "one", experimentId],
      queryFn: ({ signal }) => getFromApi(`/experiments/${experimentId}`, experimentSchema, signal),
    }),
  /** The hidden final check: whatever shows it is marked `data-private`. */
  finalCheck: (experimentId: string) =>
    queryOptions({
      queryKey: [...EXPERIMENTS, "final-check", experimentId],
      queryFn: ({ signal }) =>
        getFromApi(
          `/experiments/${experimentId}/final-check`,
          experimentFinalCheckAnswerSchema,
          signal,
        ),
    }),
  /** The end of what an ended run of the start printed, which never changes. */
  runOutput: (experimentId: string, runId: string) =>
    queryOptions({
      queryKey: [...EXPERIMENTS, "run-output", experimentId, runId],
      queryFn: ({ signal }) =>
        getFromApi(
          `/experiments/${experimentId}/runs/${runId}/output`,
          experimentRunOutputSchema,
          signal,
        ),
      staleTime: Infinity,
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

export function stopExperiment(experimentId: string): Promise<Experiment> {
  return callOfficeAction(STOP_EXPERIMENT_ACTION, { experimentId }, experimentRefusalSchema);
}

export function removeExperiment(experimentId: string): Promise<void> {
  return callOfficeAction(REMOVE_EXPERIMENT_ACTION, { experimentId });
}

export function saveFinalCheck(
  experimentId: string,
  finalCheck: ExperimentFinalCheck,
): Promise<ExperimentFinalCheckAnswer> {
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
      experimentQueries.one(experimentId).queryKey,
      experimentQueries.finalCheck(experimentId).queryKey,
    ];
  },
};
