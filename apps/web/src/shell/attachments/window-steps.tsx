import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import type { Attachment, AttachmentOwner } from "@the-office/contracts";
import { Button, Icon, type DialogStep } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { saveAttachmentToFilesSpace } from "../../api/files.ts";
import { ideaQueries, initiativeQueries, taskQueries } from "../../api/work.ts";
import {
  READING_WORK,
  useFilesSpacePickerStep,
  type FilesSpacePickerWorkOrReading,
} from "../files-space-picker/files-space-picker.tsx";
import { SAVE_TO_FILES_SPACE } from "./files-space-link-attachment-words.ts";
import {
  NO_REMOVAL,
  WithRemoveStep,
  type RemovableAttachment,
  type RemoveParts,
} from "./remove-attachment-step.tsx";

/** A file Attachment that Save to a Files space copies, with the work it belongs to. */
export type SavableAttachment = Pick<Attachment, "id" | "name" | "owner">;

/** What a file Attachment's window adds to its bar: Save and Remove, and the step either opens. */
export interface WindowParts extends RemoveParts {
  readonly saveButton: ReactNode;
}

export const NO_WINDOW_STEPS: WindowParts = { ...NO_REMOVAL, saveButton: null };

/**
 * Gives a file Attachment's window opened from its record's list its Remove (`removal`) and its
 * Save to a Files space (`saving`), each with its step. Only a record's own list offers them: Save's
 * picker ends with a toast, and only there are the shell's toasts sure to be.
 */
export function WithWindowSteps({
  file,
  removal,
  saving,
  onRemoved,
  children,
}: {
  readonly file: Pick<Attachment, "id" | "name">;
  readonly removal: RemovableAttachment | undefined;
  readonly saving: SavableAttachment | undefined;
  readonly onRemoved?: () => void;
  readonly children: (parts: WindowParts) => ReactNode;
}): ReactNode {
  const withSave = (remove: RemoveParts): ReactNode =>
    saving ? (
      <WithSaveStep file={saving}>
        {({ saveButton, step }) =>
          children({ removeButton: remove.removeButton, saveButton, step: step ?? remove.step })
        }
      </WithSaveStep>
    ) : (
      children({ ...remove, saveButton: null })
    );
  return removal ? (
    <WithRemoveStep attachment={file} removal={removal} {...(onRemoved && { onRemoved })}>
      {withSave}
    </WithRemoveStep>
  ) : (
    withSave(NO_REMOVAL)
  );
}

/**
 * Save to a Files space (spec §2.1.2): its button, and the Files space picker as a step that takes
 * the window, starting in the work's first Project space.
 */
function WithSaveStep({
  file,
  children,
}: {
  readonly file: SavableAttachment;
  readonly children: (parts: {
    readonly saveButton: ReactNode;
    readonly step: DialogStep | undefined;
  }) => ReactNode;
}): ReactNode {
  // The file the picker is open for, rather than a key on the file: a viewer stepping between
  // images keeps its window open, and the picker of the image left behind closes.
  const [pickingFor, setPickingFor] = useState<string>();
  const picking = pickingFor === file.id;
  const work = useWorkOf(file.owner, picking);
  const step = useFilesSpacePickerStep(
    picking
      ? {
          kind: "save",
          ...(work && { work }),
          name: file.name,
          onSave: (folder, onClash) =>
            saveAttachmentToFilesSpace(file.id, folder.filesSpaceId, folder.folderId, onClash),
        }
      : undefined,
    () => setPickingFor(undefined),
  );
  const saveButton = (
    <Button
      variant="secondary"
      iconLeft={<Icon name="folder-input" size={14} />}
      onClick={() => setPickingFor(file.id)}
    >
      {SAVE_TO_FILES_SPACE}
    </Button>
  );
  return children({ saveButton, step });
}

/**
 * The work's Projects, whose Project spaces the picker shows first; read only while it is open, the
 * picker waiting while they are read. A work that can't be read has none.
 */
function useWorkOf(
  owner: AttachmentOwner,
  open: boolean,
): FilesSpacePickerWorkOrReading | undefined {
  const task = useQuery({
    ...taskQueries.one(owner.kind === "task" ? owner.taskId : ""),
    enabled: open && owner.kind === "task",
  });
  const initiative = useQuery({
    ...initiativeQueries.one(owner.kind === "initiative" ? owner.initiativeId : ""),
    enabled: open && owner.kind === "initiative",
  });
  const idea = useQuery({
    ...ideaQueries.one(owner.kind === "idea" ? owner.ideaId : ""),
    enabled: open && owner.kind === "idea",
  });
  switch (owner.kind) {
    case "task":
      return workOf(task, ({ projectId }) => [projectId]);
    case "initiative":
      return workOf(initiative, ({ projectIds }) => projectIds);
    case "idea":
      return workOf(idea, ({ projectId }) => (projectId === null ? [] : [projectId]));
    case "thread":
      return undefined;
  }
}

function workOf<WorkRecord>(
  query: UseQueryResult<WorkRecord>,
  projectIdsOf: (record: WorkRecord) => readonly string[],
): FilesSpacePickerWorkOrReading | undefined {
  if (query.data !== undefined) return { projectIds: projectIdsOf(query.data) };
  return query.isPending ? READING_WORK : undefined;
}
