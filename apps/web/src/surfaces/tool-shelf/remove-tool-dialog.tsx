import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { REMOVE_SHELF_TOOL_ACTION, type ShelfTool } from "@the-office/contracts";
import { Button, Dialog } from "@the-office/ui";
import type { ReactNode } from "react";
import { callOfficeAction } from "../../api/api-client.ts";
import { SHELF_TOOLS } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";

export function RemoveToolDialog({
  tool,
  onClose,
}: {
  readonly tool: ShelfTool;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const navigate = useNavigate();
  const removing = useMutation({
    mutationFn: () => callOfficeAction(REMOVE_SHELF_TOOL_ACTION, { toolId: tool.id }),
    onSuccess: async () => {
      // Left first, so the page never says the tool isn't on the shelf any more.
      onClose();
      await navigate({ to: "/tools" });
      showToast(`${tool.name} was removed from the shelf.`);
      await queryClient.invalidateQueries({ queryKey: SHELF_TOOLS });
    },
  });
  return (
    <Dialog
      size="small"
      title={`Remove ${tool.name}?`}
      onClose={onClose}
      actions={
        <Button variant="danger" loading={removing.isPending} onClick={() => removing.mutate()}>
          Remove
        </Button>
      }
    >
      <div className="dialog-stack">
        {removing.error && (
          <RefusalAlert title={`${tool.name} wasn't removed`} error={removing.error} />
        )}
        <p className="dialog-text">
          It leaves the shelf for everyone, stops running and loses its access. Its versions, data
          and record are kept for 30 days under Removed tools.
        </p>
      </div>
    </Dialog>
  );
}
