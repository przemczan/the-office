import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
} from "@tanstack/react-query";
import type { Readiness, Task, TaskSummary } from "@the-office/contracts";
import { autoModeQuery, makeAPlan, markReady, planTask, taskQueries } from "../../api/work.ts";
import { useToast } from "../../shell/toasts.tsx";
import { useOnPlanned } from "../../shell/work/use-idea-planning.ts";
import { usePlanner } from "../../shell/work/use-planner.ts";

/**
 * Plan with the Planner: the Task moves to Planning with its planning Thread, and its page opens
 * on it. A refusal, such as a worktree that couldn't be made, shows with its reason.
 */
export function usePlanning(): UseMutationResult<Task, Error, TaskSummary> {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const onPlanned = useOnPlanned();
  return useMutation({
    mutationFn: (task: TaskSummary) => planTask(task.id),
    onSuccess: onPlanned,
    onError: (error) => showToast(error.message),
    onSettled: () => queryClient.invalidateQueries(taskQueries.list()),
  });
}

/** What Make a plan is asked: the Task, and whether it is planned in auto mode. */
export interface MakingAPlan {
  readonly task: TaskSummary;
  readonly autoMode: boolean;
}

/**
 * Make a plan: the Task moves to Planning, and the Planner starts at once from its title and
 * Description, with nothing for the user to write. The page stays where it is. The auto mode it
 * was made in is the remembered default from then on.
 */
export function useMakingAPlan(): UseMutationResult<Task, Error, MakingAPlan> {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const planner = usePlanner()?.card.name ?? "Whoever holds Plans";
  return useMutation({
    mutationFn: ({ task, autoMode }: MakingAPlan) => makeAPlan(task.id, autoMode),
    onSuccess: (planning, { autoMode }) => {
      queryClient.setQueryData(taskQueries.one(planning.id).queryKey, planning);
      queryClient.setQueryData(autoModeQuery().queryKey, { autoMode });
      showToast(
        autoMode
          ? `${planning.title} is in Planning: ${planner} is making a plan, in auto mode.`
          : `${planning.title} is in Planning: ${planner} is making a plan.`,
      );
    },
    onError: (error) => showToast(error.message),
    onSettled: () => queryClient.invalidateQueries(taskQueries.list()),
  });
}

/** Whether Make a plan starts in auto mode, as the user last chose; off until it is known. */
export function useRememberedAutoMode(): boolean {
  return useQuery(autoModeQuery()).data?.autoMode ?? false;
}

/**
 * Where Make a plan's Auto mode switch starts: the Task's effective value when it has a switch of
 * its own or is in an Initiative, else the remembered default.
 */
export function useStartingAutoMode(
  task: Pick<TaskSummary, "autoMode" | "ownAutoMode" | "initiativeId">,
): boolean {
  const remembered = useRememberedAutoMode();
  return task.ownAutoMode !== null || task.initiativeId !== null ? task.autoMode : remembered;
}

/**
 * The Task's "Before Ready" checklist, line by line, while it is in Planning or Backlog, where Mark
 * Ready is offered; undefined until it is known.
 */
export function useReadinessLines(task: TaskSummary): Readiness["lines"] | undefined {
  const readiness = useQuery({
    ...taskQueries.readiness(task.id),
    enabled: task.state === "planning" || task.state === "backlog",
  });
  return readiness.data?.lines;
}

/**
 * What Mark Ready is asked: the Task, and whether its Plan and Definition of Done are confirmed as
 * they stand, which the user agreed to when either isn't confirmed yet.
 */
export interface MarkingReady {
  readonly task: TaskSummary;
  readonly confirmPlanAndDefinitionOfDone?: boolean;
}

/** Mark Ready; a refusal, such as a Decision opened since, shows with its reason. */
export function useMarkingReady(): UseMutationResult<Task, Error, MarkingReady> {
  const queryClient = useQueryClient();
  const showToast = useToast();
  return useMutation({
    mutationFn: ({ task, confirmPlanAndDefinitionOfDone }: MarkingReady) =>
      markReady(
        task.id,
        confirmPlanAndDefinitionOfDone ? { confirmPlanAndDefinitionOfDone: true } : {},
      ),
    onSuccess: (ready) => showToast(`${ready.title} is Ready. Starting it is your call.`),
    onError: (error) => showToast(error.message),
    onSettled: () => queryClient.invalidateQueries(taskQueries.list()),
  });
}
