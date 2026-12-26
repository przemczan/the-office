import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ShelfTool } from "@the-office/contracts";
import { SHELF_TOOLS, shelfToolQueries } from "../../api/shelf-tools.ts";

/** A change of the tool, answered with the tool as it then is. */
export function useToolChange<Change>(toolId: string, change: (to: Change) => Promise<ShelfTool>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async (answered) => {
      queryClient.setQueryData(shelfToolQueries.one(toolId).queryKey, answered);
      await queryClient.invalidateQueries({ queryKey: SHELF_TOOLS });
    },
    // Another version may be in use since, which asks for something else.
    onError: () => queryClient.invalidateQueries({ queryKey: SHELF_TOOLS }),
  });
}
