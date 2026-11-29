import { useMutation, type UseMutationResult } from "@tanstack/react-query";
import { removeAttachments } from "../../api/work.ts";
import { useToast } from "../toasts.tsx";

/** What the toast says once Attachments are removed. */
export function removedToast(count: number): string {
  return count === 1 ? "Attachment removed" : `${count} Attachments removed`;
}

/**
 * Removes the Attachments by their ids, all or none, and says so in a toast. The lists drop them
 * as the service's `attachment.removed` events arrive.
 */
export function useRemoveAttachments(): UseMutationResult<void, Error, readonly string[]> {
  const showToast = useToast();
  return useMutation({
    mutationFn: removeAttachments,
    onSuccess: (_, ids) => showToast(removedToast(ids.length)),
  });
}
