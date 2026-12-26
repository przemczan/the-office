import type { ShelfTool } from "@the-office/contracts";
import { Button } from "@the-office/ui";
import type { ReactNode } from "react";
import { startBackgroundAgain } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { useToolChange } from "./use-tool-change.ts";

/** Start again, for a background part The Office stopped, with the service's words if it refuses. */
export function StartAgain({ tool }: { readonly tool: ShelfTool }): ReactNode {
  const showToast = useToast();
  const starting = useToolChange(tool.id, async () => {
    const answered = await startBackgroundAgain(tool.id);
    showToast("The background part runs again.");
    return answered;
  });
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        loading={starting.isPending}
        onClick={() => starting.mutate(undefined)}
      >
        Start again
      </Button>
      {starting.error && (
        <RefusalAlert title="Its background part wasn't started" error={starting.error} />
      )}
    </>
  );
}
