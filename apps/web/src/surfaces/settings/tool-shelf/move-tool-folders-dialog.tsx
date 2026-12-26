import type { ShelfToolsFolder } from "@the-office/contracts";
import { Button, Dialog } from "@the-office/ui";
import type { ReactNode } from "react";
import { chooseShelfToolsFolder } from "../../../api/shelf-tools-folder.ts";
import type { PickedToolsFolder } from "../../../shell/files-space-picker/files-space-picker.tsx";
import { pickerFolderPathWords } from "../../../shell/files-space-picker/files-space-picker-words.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import {
  moveThemWords,
  moveTitle,
  moveWords,
  NOTHING_CHANGED,
  type ToolWithFolder,
} from "./tool-shelf-words.ts";
import { useToolsFolderChange } from "./use-tools-folder-change.ts";

/** Asked before another tools' folder is set, as every tool's folder moves into it. */
export function MoveToolFoldersDialog({
  tools,
  from,
  to,
  onClose,
}: {
  readonly tools: readonly ToolWithFolder[];
  readonly from: ShelfToolsFolder["folder"];
  readonly to: PickedToolsFolder;
  readonly onClose: () => void;
}): ReactNode {
  const moving = useToolsFolderChange(() =>
    chooseShelfToolsFolder({ filesSpaceId: to.filesSpaceId, folderId: to.folderId }),
  );
  return (
    <Dialog
      size="small"
      title={moveTitle(tools.length)}
      onClose={onClose}
      actions={
        <Button
          variant="primary"
          loading={moving.isPending}
          onClick={() => moving.mutate(undefined, { onSuccess: onClose })}
        >
          {moveThemWords(tools.length)}
        </Button>
      }
    >
      <div className="dialog-stack">
        {moving.error && <RefusalAlert title={NOTHING_CHANGED} error={moving.error} />}
        <p className="dialog-text">
          {moveWords(tools, from, pickerFolderPathWords(to.filesSpaceName, to.path))}
        </p>
      </div>
    </Dialog>
  );
}
