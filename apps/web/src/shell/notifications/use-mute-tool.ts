import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { NamedShelfTool } from "@the-office/contracts";
import { muteTool, notificationQueries, nowQueries } from "../../api/notifications.ts";
import { useToast } from "../toasts.tsx";

/** Mutes a tool's own Notifications for the signed-in user alone, saying where to undo it. */
export function useMuteTool(): (tool: NamedShelfTool) => void {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const { mutate } = useMutation({
    mutationFn: ({ id }: NamedShelfTool) => muteTool(id),
    onSuccess: (muted, { name }) => {
      queryClient.setQueryData(notificationQueries.mutedTools().queryKey, muted);
      void queryClient.invalidateQueries({ queryKey: nowQueries.sinceYouLeft().queryKey });
      showToast(`${name} is muted for you. Unmute it in Account › Notifications.`);
    },
    onError: ({ message }, { name }) => showToast(`${name} wasn't muted. ${message}`),
  });
  return mutate;
}
