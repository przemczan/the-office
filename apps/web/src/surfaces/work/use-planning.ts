import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
} from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { Readiness, Task, TaskSummary } from "@the-office/contracts";
import { threadQueries } from "../../api/conversations.ts";
import {
  autoModeQuery,
  makeAPlan,
  markReady,
  moveBackToBacklog,
  planTask,
  taskQueries,
} from "../../api/work.ts";
import { useToast } from "../../shell/toasts.tsx";
import { usePlanner } from "../../shell/work/use-planner.ts";

/**
 * Whether the Planner's own Thread on the Task is open, as the Planner's conversation tab has it.
 * With `read` false it only looks at what is already read, such as on the Task page, where the
 * conversation is always read, so a board card reads nothing.
 */
export function usePlannersThreadOpen(taskId: string, read = true): boolean {
  const planner = usePlanner();
  const tabs = useQuery({
    ...threadQueries.conversationOnTask(taskId),
    enabled: read && planner !== undefined,
  }).data?.tabs;
  return (
    tabs?.some(({ roleKey, threadId }) => roleKey === planner?.key && threadId !== null) ?? false
  );
}

/** Opens the Task's page on the Planner's tab, keeping what else the address shows on that page. */
export function useOpenPlannersTab(): (taskId: string) => Promise<void> {
  const navigate = useNavigate();
  const planner = usePlanner();
  return async (taskId) => {
    if (!planner) return;
    await navigate({
      to: "/tasks/$taskId",
      params: { taskId },
      search: (shown) => ({ ...shown, taskThread: planner.key }),
      resetScroll: false,
    });
  };
}

/**
 * Opens the Thread the Task was planned in: the Planner's tab, or the Initiative's planning Thread
 * when it was planned there; undefined when there is none to open.
 */
export function useOpenPlanningThread(taskId: string): (() => void) | undefined {
  const navigate = useNavigate();
  const planner = usePlanner();
  const openPlannersTab = useOpenPlannersTab();
  const tabs = useQuery(threadQueries.conversationOnTask(taskId)).data?.tabs;
  const tab = tabs?.find(({ roleKey }) => roleKey === planner?.key);
  if (!tab) return undefined;
  const elsewhere = tab.planningThreadElsewhere;
  if (elsewhere !== null) {
    return () =>
      void navigate({
        to: "/work/initiatives/$initiativeId",
        params: { initiativeId: elsewhere.initiativeId },
        search: { initiativeThread: elsewhere.threadId },
      });
  }
  return tab.threadId === null ? undefined : () => void openPlannersTab(taskId);
}

/**
 * Plan with the Planner: the Planner's planning Thread opens on the Task, which stays in Backlog
 * until the Planner moves it to Planning when the user asks, and its page opens on the Planner's
 * tab. A refusal shows with its reason.
 */
export function usePlanning(): UseMutationResult<Task, Error, TaskSummary> {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const openPlannersTab = useOpenPlannersTab();
  return useMutation({
    mutationFn: (task: TaskSummary) => planTask(task.id),
    onSuccess: async (task) => {
      await queryClient.invalidateQueries(threadQueries.conversationOnTask(task.id));
      await openPlannersTab(task.id);
    },
    onError: (error) => showToast(error.message),
    onSettled: () => queryClient.invalidateQueries(taskQueries.list()),
  });
}

/**
 * Back to Backlog: a Task in Planning, or a Ready one that hasn't started, goes back to Backlog, its
 * Plan, Definition of Done, Pipeline proposal and planning Thread kept, not confirmed. A refusal shows
 * with its reason.
 */
export function useMovingBackToBacklog(): UseMutationResult<Task, Error, TaskSummary> {
  const queryClient = useQueryClient();
  const showToast = useToast();
  return useMutation({
    mutationFn: (task: TaskSummary) => moveBackToBacklog(task.id),
    onSuccess: (backlog) => {
      queryClient.setQueryData(taskQueries.one(backlog.id).queryKey, backlog);
      showToast(
        `${backlog.title} is back in Backlog: its Plan and Definition of Done are kept, not confirmed.`,
      );
    },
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
 * Ready is offered; undefined until it is known. A whole Task, as its page has it, asks for its own,
 * which its page shows too; a card's summary finds it in the one list every card shares.
 */
export function useReadinessLines(task: TaskSummary | Task): Readiness["lines"] | undefined {
  const shown = isMarkedReadyFrom(task);
  const whole = isWholeTask(task);
  const own = useQuery({ ...taskQueries.readiness(task.id), enabled: shown && whole });
  const onTheBoard = useQuery({
    ...taskQueries.readinessOnTheBoard(),
    enabled: shown && !whole,
    select: (every) => every.find(({ taskId }) => taskId === task.id)?.lines,
  });
  return whole ? own.data?.lines : onTheBoard.data;
}

/**
 * Holds the cards' one readiness list for the board that shows `tasks`: the cards mount anew as they
 * move into their Initiative's blocks, and a read no part holds any more is cancelled and sent again.
 */
export function useHoldReadiness(tasks: readonly TaskSummary[]): void {
  useQuery({
    ...taskQueries.readinessOnTheBoard(),
    enabled: tasks.some(isMarkedReadyFrom),
    // The cards show it; the board needn't render as it arrives.
    notifyOnChangeProps: [],
  });
}

/** Whether Mark Ready is offered on the Task's state, so it has a "Before Ready" checklist. */
function isMarkedReadyFrom({ state }: Pick<TaskSummary, "state">): boolean {
  return state === "planning" || state === "backlog";
}

/** Whether the Task is the whole Task, as its page reads it, rather than a list's summary. */
export function isWholeTask(task: TaskSummary | Task): task is Task {
  return "plan" in task;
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
