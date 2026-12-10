import type { DialogStep } from "@the-office/ui";
import { useState, type Dispatch, type SetStateAction } from "react";
import type { AttachedAs, PickedEntry } from "../files-space-picker/files-space-picker-use.ts";
import { useFilesSpacePickerStep } from "../files-space-picker/files-space-picker.tsx";
import { pendingPicks, type PendingAttachment } from "./pending-attachment.ts";

/** Add › From a Files space in a window whose record isn't added yet: the picker as its step. */
export interface PendingFilesSpacePicks {
  readonly open: () => void;
  /** For the window's `Dialog`, while the picker is open. */
  readonly step: DialogStep | undefined;
}

/**
 * The Files space picker as a step of New Task or Capture an Idea: what it picks joins `pending`, to
 * be attached as links or copies, as chosen, once the record is added. Its "For this work" is the
 * Project chosen, if any.
 */
export function usePendingFilesSpacePicks(
  projectId: string | null | undefined,
  onPendingChange: Dispatch<SetStateAction<readonly PendingAttachment[]>>,
): PendingFilesSpacePicks {
  const [picking, setPicking] = useState(false);
  const step = useFilesSpacePickerStep(
    picking
      ? {
          kind: "attach",
          heldUntilAdded: true,
          ...(projectId && { work: { projectIds: [projectId] } }),
          // Only the window holds what is pending, so the count is learned as its update runs.
          onAttach: (picked, as) =>
            new Promise<number>((answer) =>
              onPendingChange((left) => {
                const fresh = pendingPicks(notHeldYet(left, picked, as), as);
                answer(fresh.length);
                return fresh.length === 0 ? left : [...left, ...fresh];
              }),
            ),
        }
      : undefined,
    () => setPicking(false),
  );
  return { open: () => setPicking(true), step };
}

/** The picks not pending already as the same file or folder of the same Files space, attached alike. */
function notHeldYet(
  pending: readonly PendingAttachment[],
  picked: readonly PickedEntry[],
  as: AttachedAs,
): readonly PickedEntry[] {
  return picked.filter(
    ({ entry }) =>
      !pending.some(
        (held) =>
          held.kind === "files-space" &&
          held.as === as &&
          held.picked.entry.filesSpaceId === entry.filesSpaceId &&
          held.picked.entry.id === entry.id,
      ),
  );
}
