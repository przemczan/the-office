import { Dialog, type DialogStep } from "@the-office/ui";
import type { ReactNode } from "react";
import type { FilesSpacePickerUse } from "./files-space-picker-use.ts";
import { usePickerView } from "./use-picker-view.tsx";

export {
  addressesOf,
  READING_WORK,
  type AttachedAs,
  type FilesSpacePickerAttach,
  type FilesSpacePickerChoose,
  type FilesSpacePickerSave,
  type FilesSpacePickerSetProjectSpace,
  type FilesSpacePickerSetToolsFolder,
  type FilesSpacePickerUse,
  type FilesSpacePickerWork,
  type FilesSpacePickerWorkOrReading,
  type PickedEntry,
  type PickedFolder,
  type PickedFolderAt,
  type PickedToolsFolder,
} from "./files-space-picker-use.ts";

// The Files space picker (spec screens/files-space-picker.md): a medium window keeping its height,
// or, opened from inside a window, a step that takes that window's body and bar.

export interface FilesSpacePickerProps {
  readonly use: FilesSpacePickerUse;
  readonly onClose: () => void;
}

/** The picker in a window of its own, for a use. */
export function FilesSpacePicker({ use, onClose }: FilesSpacePickerProps): ReactNode {
  const view = usePickerView(use, onClose, false);
  if (view === undefined) return null;
  return (
    <Dialog
      size="medium"
      keepsHeight
      title={view.title}
      unsavedChanges={view.unsavedChanges}
      step={view.innerStep}
      actions={view.actions}
      moreActions={view.moreActions}
      onClose={onClose}
    >
      {view.content}
    </Dialog>
  );
}

/**
 * The picker as a step of a host window (spec 4.1 "A step before an action"): the host passes the
 * step to its own `Dialog`'s `step`, and sets `use` to undefined on `onClose` (Cancel, Esc, Back, or
 * done). Each time `use` goes from undefined to a use, the picker starts afresh. Its own steps (New
 * folder, A name already there) show at the foot of its body, their action in the bar, and Cancel
 * goes back from them first.
 */
export function useFilesSpacePickerStep(
  use: FilesSpacePickerUse | undefined,
  onClose: () => void,
): DialogStep | undefined {
  const view = usePickerView(use, onClose, true);
  if (view === undefined) return undefined;
  const inner = view.innerStep;
  return {
    content: view.content,
    actions: inner ? inner.actions : view.actions,
    onCancel: inner ? inner.onCancel : onClose,
    takesWindow: {
      title: view.title,
      moreActions: inner ? undefined : view.moreActions,
      keepsHeight: true,
      unsavedChanges: view.unsavedChanges,
    },
  };
}
