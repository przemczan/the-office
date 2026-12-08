import { useMutation, useQueryClient, type UseMutationResult } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { Idea, Task } from "@the-office/contracts";
import { ideaQueries, planIdea, taskQueries } from "../../api/work.ts";
import { useToast } from "../toasts.tsx";
import type { IdeaShapeChoice } from "./shape-idea-dialog.tsx";
import { usePlanner } from "./use-planner.ts";

/** Plan as a Task with the Planner: the Idea becomes a Task in the Project, its planning Thread open. */
export function useIdeaPlanning(idea: Idea): UseMutationResult<Task, Error, IdeaShapeChoice> {
  const queryClient = useQueryClient();
  const onPlanned = useOnPlanned();
  return useMutation({
    // Planning makes a Feature: the Planner can change its Kind.
    mutationFn: ({ projectId }: IdeaShapeChoice) => planIdea(idea.id, projectId),
    onSuccess: onPlanned,
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries(ideaQueries.list()),
        queryClient.invalidateQueries(taskQueries.list()),
      ]),
  });
}

/**
 * The Task is in Backlog with the Planner's planning Thread open: its page opens on the Planner's
 * tab, where the Planner joins on the user's first message.
 */
export function useOnPlanned(): (task: Task) => Promise<void> {
  const showToast = useToast();
  const navigate = useNavigate();
  const planner = usePlanner();
  const plannerName = planner?.card.name ?? "whoever holds Plans";
  return async (task) => {
    showToast(
      `${task.title} is in Backlog: talk it through with ${plannerName}, who moves it to Planning when you ask.`,
    );
    await navigate({
      to: "/tasks/$taskId",
      params: { taskId: task.id },
      search: planner ? { taskThread: planner.key } : {},
    });
  };
}
