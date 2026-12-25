import { queryOptions, type QueryClient } from "@tanstack/react-query";
import {
  publishBranchChoicesSchema,
  PUBLISH_BRANCH_ACTION,
  type PublishBranchAction,
  type PublishBranchAnswer,
  type PublishBranchInput,
} from "@the-office/contracts";
import { callOfficeAction, getFromApi } from "./api-client.ts";
import { projectQueries } from "./projects.ts";

function everyChoiceKey(projectId: string) {
  return [...projectQueries.one(projectId).queryKey, "publish-a-branch"] as const;
}

export const publishBranchQueries = {
  /**
   * The Publish a branch window's choices for a Project: its branches with why each can't be the
   * source, its Pipeline's ticks, and the figures of the chosen pair, all as known here: the window
   * fetches the remote apart from it (`projectQueries.branches`). Under the Project's key, so its
   * events read it again; read afresh whenever the window opens, as a branch's state moves.
   */
  choices: (
    projectId: string,
    source: string | undefined,
    target: string | undefined,
    action: PublishBranchAction,
  ) =>
    queryOptions({
      queryKey: [...everyChoiceKey(projectId), source, target, action],
      queryFn: ({ signal }) => {
        const query = new URLSearchParams({ action });
        if (source !== undefined) query.set("source", source);
        if (target !== undefined) query.set("target", target);
        return getFromApi(
          `/projects/${encodeURIComponent(projectId)}/publish-a-branch?${query}`,
          publishBranchChoicesSchema,
          signal,
        );
      },
      staleTime: 0,
    }),
};

/**
 * Reads the Project's choices again, as after a fetch. A reading still under way is dropped first,
 * since it may have read the branches from before.
 */
export async function readPublishBranchChoicesAgain(
  queryClient: QueryClient,
  projectId: string,
): Promise<void> {
  const queryKey = everyChoiceKey(projectId);
  await queryClient.cancelQueries({ queryKey });
  await queryClient.invalidateQueries({ queryKey });
}

/**
 * Makes a Publish a branch Task and starts it, or queues it; answers with why it didn't start,
 * and is refused with every reason when the choice can't be published.
 */
export function publishBranch(input: PublishBranchInput): Promise<PublishBranchAnswer> {
  return callOfficeAction(PUBLISH_BRANCH_ACTION, input);
}
