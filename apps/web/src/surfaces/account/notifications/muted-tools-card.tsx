import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Card } from "@the-office/ui";
import type { ReactNode } from "react";
import { notificationQueries, nowQueries, unmuteTool } from "../../../api/notifications.ts";
import { ToolMark } from "../../../shell/tool-mark.tsx";
import { AccountCardTitle } from "../account-card-title.tsx";
import { NotificationsProblem } from "./notifications-problem.tsx";

/** The tools whose own Notifications the signed-in user stopped, each with Unmute. */
export function MutedToolsCard(): ReactNode {
  const queryClient = useQueryClient();
  const mutedTools = useQuery(notificationQueries.mutedTools());
  const unmuting = useMutation({
    mutationFn: unmuteTool,
    onSuccess: (muted) => {
      queryClient.setQueryData(notificationQueries.mutedTools().queryKey, muted);
      void queryClient.invalidateQueries({ queryKey: nowQueries.sinceYouLeft().queryKey });
    },
  });
  return (
    <Card title={<AccountCardTitle icon="bell-off">Muted tools</AccountCardTitle>}>
      {mutedTools.data?.length === 0 && (
        <p className="account-note">None. Mute one on its Notification.</p>
      )}
      {mutedTools.data && mutedTools.data.length > 0 && (
        <ul className="muted-tools">
          {mutedTools.data.map((tool) => (
            <li key={tool.id}>
              <ToolMark tool={tool} size="head" />
              <span className="muted-tool-name">{tool.name}</span>
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Unmute ${tool.name}`}
                disabled={unmuting.isPending}
                onClick={() => unmuting.mutate(tool.id)}
              >
                Unmute
              </Button>
            </li>
          ))}
        </ul>
      )}
      <NotificationsProblem title="Muted tools can't be read" error={mutedTools.error} />
      <NotificationsProblem title="The tool can't be unmuted" error={unmuting.error} />
    </Card>
  );
}
