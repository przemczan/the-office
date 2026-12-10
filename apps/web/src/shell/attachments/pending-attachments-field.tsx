import { Field, Icon, IconButton } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { ENTRY_KIND_ICONS, entryKindShown } from "../files-spaces/files-space-words.ts";
import { AddAttachmentMenu } from "./add-attachment-menu.tsx";
import { AttachmentPicker } from "./attachment-picker.tsx";
import { FilesSpaceLinkMark } from "./files-space-link-chip.tsx";
import { usePastedFiles } from "./pasted-files.ts";
import { pendingName, type PendingAttachment } from "./pending-attachment.ts";

/**
 * A dialog's optional Attachments, before its record is added: chips for those chosen, picked by
 * file, screenshot or link, from a Files space, or pasted from the clipboard anywhere in the dialog.
 * A pick held as a Files space link carries the gallery's link mark, telling it from a copy.
 */
export function PendingAttachmentsField({
  pending,
  onChange,
  onFromFilesSpace,
}: {
  readonly pending: readonly PendingAttachment[];
  readonly onChange: (pending: readonly PendingAttachment[]) => void;
  /** Opens the Files space picker as a step of the dialog, its picks added to `pending`. */
  readonly onFromFilesSpace: () => void;
}): ReactNode {
  const [picking, setPicking] = useState(false);
  usePastedFiles((files) =>
    onChange([...pending, ...files.map((file): PendingAttachment => ({ kind: "file", file }))]),
  );
  return (
    <Field label="Attachments" hint="Optional. An image on the clipboard can be pasted here too.">
      <div className="pending-attachments">
        {pending.map((attachment, index) => (
          <span key={`${index}-${pendingName(attachment)}`} className="attachment-chip">
            <span className="attachment-open">
              <Icon name={pendingIcon(attachment)} size={14} />
              {pendingName(attachment)}
            </span>
            {attachment.kind === "files-space" && attachment.as === "links" && (
              <FilesSpaceLinkMark kind={attachment.picked.entry.kind} />
            )}
            <IconButton
              size="xs"
              icon={<Icon name="x" size={12} />}
              label={`Remove ${pendingName(attachment)}`}
              onClick={() => onChange(pending.filter((_, at) => at !== index))}
            />
          </span>
        ))}
        {picking ? (
          <AttachmentPicker onPick={(attachment) => onChange([...pending, attachment])} />
        ) : (
          <div>
            <AddAttachmentMenu
              inWindow
              align="start"
              onUpload={() => setPicking(true)}
              onFromFilesSpace={onFromFilesSpace}
            />
          </div>
        )}
      </div>
    </Field>
  );
}

function pendingIcon(pending: PendingAttachment): string {
  if (pending.kind === "files-space") return ENTRY_KIND_ICONS[entryKindShown(pending.picked.entry)];
  return pending.kind === "link" ? "link" : "file";
}
