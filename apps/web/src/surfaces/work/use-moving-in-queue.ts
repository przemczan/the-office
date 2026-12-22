import { useMutation, useQueryClient } from "@tanstack/react-query";
import { moveInQueue, taskQueries } from "../../api/work.ts";
import { useToast } from "../../shell/toasts.tsx";
import { queueAfterMove } from "./board-queue.ts";
import { queueMoveWords } from "./queue-move-words.ts";

/**
 * Moves queued Tasks where they were dropped at once, and says which blocker or waiting Task moved
 * along or stopped them. The queue read again shows those too; a refusal puts the order back.
 */
export function useMovingInQueue() {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const { queryKey } = taskQueries.queue();
  return useMutation({
    mutationFn: moveInQueue,
    onMutate: async (move) => {
      await queryClient.cancelQueries({ queryKey });
      const before = queryClient.getQueryData(queryKey);
      queryClient.setQueryData(queryKey, (queue) => queue && queueAfterMove(queue, move));
      return { before };
    },
    onSuccess: (moved) => {
      const words = queueMoveWords(moved);
      if (words !== undefined) showToast(words);
    },
    onError: (error, _move, context) => {
      queryClient.setQueryData(queryKey, context?.before);
      showToast(error.message);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
}
