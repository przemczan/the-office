import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { Server } from "@the-office/contracts";
import { Button, Dialog } from "@the-office/ui";
import type { ReactNode } from "react";
import { removeServer, serverQueries } from "../../../api/servers.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";

/** "Remove <Server>?": The Office forgets it; the machine itself isn't touched. */
export function RemoveServerDialog({
  server,
  onClose,
}: {
  readonly server: Server;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const navigate = useNavigate();
  const removing = useMutation({
    mutationFn: () => removeServer(server.id),
    onSuccess: async () => {
      // Left first, so the page never says the Server isn't here any more.
      onClose();
      await navigate({ to: "/settings/servers" });
      await queryClient.invalidateQueries({ queryKey: serverQueries.list().queryKey });
      showToast(`${server.name} was removed.`);
    },
  });
  return (
    <Dialog
      size="small"
      title={`Remove ${server.name}?`}
      onClose={onClose}
      actions={
        <Button variant="danger" loading={removing.isPending} onClick={() => removing.mutate()}>
          Remove
        </Button>
      }
    >
      <div className="dialog-stack">
        {removing.error && (
          <RefusalAlert title={`${server.name} can't be removed`} error={removing.error} />
        )}
        <p className="dialog-text">
          The Office forgets its address and its host key. Nothing changes on the machine itself.
        </p>
      </div>
    </Dialog>
  );
}
