import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  USE_SHELF_TOOL_VERSION_ACTION,
  type ShelfTool,
  type ShelfToolData,
  type ShelfToolVersion,
} from "@the-office/contracts";
import { Button, Dialog } from "@the-office/ui";
import type { ReactNode } from "react";
import { callOfficeAction } from "../../api/api-client.ts";
import { SHELF_TOOLS, startReviewedShelfToolVersion } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { DataToStartWith, useStartingData } from "./data-to-start-with.tsx";

/**
 * Use another version that needs no review: a small confirmation, or, for one that reads an older
 * shape than the saved data has, the choice of the data it starts with (spec 2.19, "Going back").
 */
export function UseVersionDialog({
  tool,
  version,
  onClose,
}: {
  readonly tool: ShelfTool;
  readonly version: ShelfToolVersion;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const starting = useStartingData(tool, version);
  const { chosen, saved } = starting;
  const using = useMutation({
    mutationFn: () =>
      chosen
        ? startReviewedShelfToolVersion(tool.id, version.number, { data: chosen })
        : callOfficeAction(USE_SHELF_TOOL_VERSION_ACTION, {
            toolId: tool.id,
            version: version.number,
          }),
    onSuccess: () => {
      onClose();
      showToast(`${tool.name} opens as version ${version.number} now.`);
    },
    // Refused too, as the data may have changed shape or the copy gone since they were read.
    onSettled: () => queryClient.invalidateQueries({ queryKey: SHELF_TOOLS }),
  });
  return (
    <Dialog
      size={chosen ? "medium" : "small"}
      title={`Use version ${version.number}?`}
      unsavedChanges={false}
      onClose={onClose}
      actions={
        <Button
          variant="primary"
          loading={using.isPending || !starting.known}
          onClick={() => using.mutate()}
        >
          Use version {version.number}
        </Button>
      }
    >
      <div className="dialog-stack">
        {using.error && (
          <RefusalAlert title={`Version ${version.number} isn't in use`} error={using.error} />
        )}
        <p className="dialog-text">
          {tool.name} opens as version {version.number} for everyone.{" "}
          {!chosen && savedDataWords(version, saved)} The other versions stay in the list, and the
          next change is made from this one.
        </p>
        <DataToStartWith version={version.number} starting={starting} disabled={using.isPending} />
      </div>
    </Dialog>
  );
}

function savedDataWords(version: ShelfToolVersion, saved: ShelfToolData | undefined): string {
  return saved !== undefined && version.dataFormat > saved.dataFormat
    ? "It keeps its saved data in another shape, so a copy from before is kept for 30 days, on the Data tab."
    : "Your saved data stays as it is.";
}
