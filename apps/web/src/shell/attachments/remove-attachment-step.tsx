import type { Attachment, FilesSpaceEntryKind } from "@the-office/contracts";
import { Alert, Button, Icon, Tooltip, type DialogStep } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { staysInFilesSpaceWords } from "./files-space-link-attachment-words.ts";
import { useRemoveAttachments } from "./use-remove-attachments.ts";

/**
 * Where an Attachment is opened from its record's list, which can remove it: the record's kind in
 * the window's words, "Task", "Idea" or "Initiative".
 */
export interface AttachmentRemoval {
  readonly owner: string;
}

/** `AttachmentRemoval` for one Attachment: who added it when that isn't the signed-in user. */
export interface RemovableAttachment extends AttachmentRemoval {
  readonly kind: Attachment["kind"];
  readonly lockedBy: string | undefined;
  /** For a Files space link, what it is to, where The Office knows. */
  readonly linksTo?: FilesSpaceEntryKind | undefined;
}

const ONLY_THE_ADDER_REMOVES = "Only the user who added an Attachment can remove it.";

/** Says on hover or focus who added what can't be removed, and the rule. */
export function AddedByTip({
  by,
  children,
}: {
  readonly by: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <Tooltip
      focusable
      content={
        <>
          Added by {by}
          <small className="tooltip-sub">{ONLY_THE_ADDER_REMOVES}</small>
        </>
      }
    >
      {children}
    </Tooltip>
  );
}

/** What Remove adds to a window: its button for the bar and the step it opens over the bar. */
export interface RemoveParts {
  readonly removeButton: ReactNode;
  readonly step: DialogStep | undefined;
}

/** A window with no removal to offer. */
export const NO_REMOVAL: RemoveParts = { removeButton: null, step: undefined };

/**
 * Gives `children` a window's Remove, the last action of its bar, and the step it opens over the
 * bar (a window can't open over another window): Remove is disabled for another's Attachment, its
 * tooltip naming who added it. After the removal `onRemoved` runs, as when a window closes.
 */
export function WithRemoveStep({
  attachment,
  removal,
  onRemoved,
  children,
}: {
  readonly attachment: Pick<Attachment, "id" | "name">;
  readonly removal: RemovableAttachment;
  readonly onRemoved?: () => void;
  readonly children: (parts: RemoveParts) => ReactNode;
}): ReactNode {
  // The Attachment asked about, so a viewer that stepped on to another asks nothing.
  const [askedFor, setAskedFor] = useState<string>();
  const removing = useRemoveAttachments();
  const remove = (
    <Button
      variant="danger-ghost"
      iconLeft={<Icon name="trash-2" size={14} />}
      disabled={removal.lockedBy !== undefined}
      onClick={() => setAskedFor(attachment.id)}
    >
      Remove
    </Button>
  );
  const removeButton =
    removal.lockedBy === undefined ? (
      remove
    ) : (
      <AddedByTip by={removal.lockedBy}>{remove}</AddedByTip>
    );
  const step: DialogStep | undefined =
    askedFor === attachment.id
      ? {
          content: (
            <>
              <strong>Remove “{attachment.name}” for good?</strong> It leaves this {removal.owner}{" "}
              for everyone.
              {removal.kind === "image" && " A message that carried it shows “Image removed”."}
              {removal.kind === "files-space-link" &&
                ` ${staysInFilesSpaceWords(removal.linksTo)}`}{" "}
              This can't be undone.
              {removing.error && (
                <Alert tone="danger" title="It wasn't removed">
                  {removing.error.message}
                </Alert>
              )}
            </>
          ),
          actions: (
            <Button
              variant="danger"
              iconLeft={<Icon name="trash-2" size={14} />}
              loading={removing.isPending}
              onClick={() =>
                removing.mutate([attachment.id], {
                  onSuccess: () => {
                    setAskedFor(undefined);
                    onRemoved?.();
                  },
                })
              }
            >
              Remove the {NOUNS[removal.kind]}
            </Button>
          ),
          onCancel: () => {
            removing.reset();
            setAskedFor(undefined);
          },
        }
      : undefined;
  return children({ removeButton, step });
}

const NOUNS: Readonly<Record<Attachment["kind"], string>> = {
  image: "image",
  document: "document",
  file: "file",
  link: "link",
  "files-space-link": "link",
};
