import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ShelfTool } from "@the-office/contracts";
import { SHELF_TOOLS, shelfToolQueries } from "../../api/shelf-tools.ts";

/**
 * A change of the tool, answered with the tool as it then is. One that `forgets` leaves nothing of
 * what it sent in the page's memory once its window is closed.
 */
export function useToolChange<Change>(
  toolId: string,
  change: (to: Change) => Promise<ShelfTool>,
  { forgets = false }: { readonly forgets?: boolean } = {},
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    ...(forgets && { gcTime: 0 }),
    onSuccess: async (answered) => {
      queryClient.setQueryData(shelfToolQueries.one(toolId).queryKey, answered);
      await queryClient.invalidateQueries({ queryKey: SHELF_TOOLS });
    },
    // Another version may be in use since, which asks for something else.
    onError: () => queryClient.invalidateQueries({ queryKey: SHELF_TOOLS }),
  });
}
