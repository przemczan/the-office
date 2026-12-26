import {
  queryOptions,
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from "@tanstack/react-query";
import {
  projectRoutinesSchema,
  routineDueTimesSchema,
  routineEnginesSchema,
  routineRunSchema,
  routineRunsSchema,
  routineSchema,
  routineWebEventSchema,
  taskRoutineFindingSchema,
  type Routine,
  type RoutineConfirmation,
  type RoutineFields,
  type RoutineRun,
  type RoutineSchedule,
  type RoutineWebEvent,
} from "@the-office/contracts";
import { deleteFromApi, getFromApi, sendToApi } from "./api-client.ts";
import type { EventInvalidations } from "./event-stream-provider.tsx";
import { projectQueries } from "./projects.ts";
import { ROUTINES } from "./routine-keys.ts";

function projectPath(projectId: string): `/${string}` {
  return `/projects/${encodeURIComponent(projectId)}/routines`;
}

export const routineQueries = {
  /** The Project's Routines by title, with the office's time zone. */
  ofProject: (projectId: string) =>
    queryOptions({
      queryKey: [...ROUTINES, "project", projectId],
      queryFn: ({ signal }) => getFromApi(projectPath(projectId), projectRoutinesSchema, signal),
    }),
  /** One Routine by its id, for a card that doesn't know its Project; refused once it is removed. */
  one: (routineId: string) =>
    queryOptions({
      queryKey: [...ROUTINES, "one", routineId],
      queryFn: ({ signal }) => getFromApi(`/routines/${routineId}`, routineSchema, signal),
      retry: false,
    }),
  /** A Routine's runs kept, newest first. */
  runs: (routineId: string) =>
    queryOptions({
      queryKey: [...ROUTINES, "runs", routineId],
      queryFn: ({ signal }) => getFromApi(`/routines/${routineId}/runs`, routineRunsSchema, signal),
    }),
  /** Where a finding's Task comes from; null for any other Task. */
  taskFinding: (taskId: string) =>
    queryOptions({
      queryKey: [...ROUTINES, "task-finding", taskId],
      queryFn: ({ signal }) =>
        getFromApi(`/tasks/${taskId}/routine-finding`, taskRoutineFindingSchema, signal),
    }),
  /** The engines a Pipeline's Stages would run on, for the editor's Usage cap. */
  engines: (projectId: string, pipelineId: string) =>
    queryOptions({
      queryKey: [...ROUTINES, "engines", projectId, pipelineId],
      queryFn: ({ signal }) =>
        getFromApi(
          `${projectPath(projectId)}/engines?${new URLSearchParams({ pipelineId }).toString()}`,
          routineEnginesSchema,
          signal,
        ),
    }),
  /** A schedule's next three due times, as the editor shows them while it is chosen. */
  dueTimes: (projectId: string, schedule: RoutineSchedule, routineId: string | undefined) =>
    queryOptions({
      queryKey: [...ROUTINES, "due-times", projectId, schedule, routineId],
      queryFn: ({ signal }) => {
        const search = new URLSearchParams({ schedule: JSON.stringify(schedule) });
        if (routineId !== undefined) search.set("routineId", routineId);
        return getFromApi(
          `${projectPath(projectId)}/due-times?${search.toString()}`,
          routineDueTimesSchema,
          signal,
        );
      },
      staleTime: 0,
      retry: false,
    }),
};

export function addRoutine(projectId: string, fields: RoutineFields): Promise<Routine> {
  return sendToApi("POST", projectPath(projectId), fields, routineSchema);
}

/** Changes the fields given; the others stay. */
export function changeRoutine(routineId: string, fields: Partial<RoutineFields>): Promise<Routine> {
  return sendToApi("PUT", `/routines/${routineId}`, fields, routineSchema);
}

export function switchRoutine(routineId: string, on: boolean): Promise<Routine> {
  return sendToApi("PUT", `/routines/${routineId}/on`, { on }, routineSchema);
}

/** Confirms the Plan, Definition of Done and Pipeline as they were read. */
export function confirmRoutine(
  routineId: string,
  confirmation: RoutineConfirmation,
): Promise<Routine> {
  return sendToApi("POST", `/routines/${routineId}/confirmation`, confirmation, routineSchema);
}

/** Starts a run by hand; one that can't start is answered as such a run, not refused. */
export function runRoutineNow(routineId: string): Promise<RoutineRun> {
  return sendToApi("POST", `/routines/${routineId}/runs`, undefined, routineRunSchema);
}

export function removeRoutine(routineId: string): Promise<void> {
  return deleteFromApi(`/routines/${routineId}`);
}

/** A change of a Project's Routines; it ends once they are read again, so the page never shows the old. */
export function useRoutineChange<Input, Result>(
  change: (input: Input) => Promise<Result>,
): UseMutationResult<Result, Error, Input> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ROUTINES }),
  });
}

export const routineEventInvalidations: Readonly<
  Record<RoutineWebEvent["type"], EventInvalidations[string]>
> = {
  "routine.changed": (event) => {
    const parsed = routineWebEventSchema.safeParse(event);
    if (!parsed.success) return [ROUTINES];
    const { projectId, routineId } = parsed.data;
    return [
      routineQueries.ofProject(projectId).queryKey,
      routineQueries.one(routineId).queryKey,
      routineQueries.runs(routineId).queryKey,
      // A run can find any finding's Task again.
      [...ROUTINES, "task-finding"],
      // An unchanged schedule's due times count from its last save.
      [...ROUTINES, "due-times", projectId],
      // Each change is a Project setting change, which Recent activity shows.
      projectQueries.settingChanges(projectId).queryKey,
    ];
  },
};
