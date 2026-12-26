import { useMutation, useQueryClient, type UseMutationResult } from "@tanstack/react-query";
import type { ShelfToolsFolder } from "@the-office/contracts";
import { filesSpaceQueries, tryConnectionAgain } from "../../../api/files.ts";
import { shelfToolsFolderQueries } from "../../../api/shelf-tools-folder.ts";

/** A change of the tools' folder, whose answer shows at once in place of what was read. */
export function useToolsFolderChange<Given = void>(
  change: (given: Given) => Promise<ShelfToolsFolder>,
): UseMutationResult<ShelfToolsFolder, Error, Given> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async (answered) => {
      const { queryKey } = shelfToolsFolderQueries.shown();
      // A read sent before the change would put the state before it back.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, answered);
      // The move goes on while the answer is made, so it may have ended since.
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: shelfToolsFolderQueries.marks().queryKey });
    },
  });
}

/** Try again on an Unreachable Files space, reading the tools' folders again as it answers. */
export function useTryStorageAgain(filesSpaceId: string): UseMutationResult<unknown, Error, void> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => tryConnectionAgain(filesSpaceId),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: shelfToolsFolderQueries.shown().queryKey }),
        queryClient.invalidateQueries({ queryKey: filesSpaceQueries.list().queryKey }),
      ]),
  });
}
