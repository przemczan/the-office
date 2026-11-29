import type { Attachment, AttachmentOwner } from "@the-office/contracts";
import { Button, Checkbox, Dialog, Icon, Tooltip, useCloseOnEscape } from "@the-office/ui";
import { useRef, useState, type ReactNode } from "react";
import { AttachmentGallery } from "../../shell/attachments/attachment-gallery.tsx";
import type { AttachmentRound } from "../../shell/attachments/attachment-rounds.ts";
import {
  pickedAmong,
  pickedMark,
  pressAll,
  pressAttachment,
  type AttachmentSelection,
} from "../../shell/attachments/attachment-selection.ts";
import { useAttachmentAuthors } from "../../shell/attachments/use-attachment-authors.ts";
import { useRemoveAttachments } from "../../shell/attachments/use-remove-attachments.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";

const OWNER_WORDS: Readonly<Record<AttachmentOwner["kind"], string>> = {
  task: "Task",
  initiative: "Initiative",
  idea: "Idea",
  thread: "Thread",
};

/** The Attachments in the order they are shown, oldest round first, a round's images first. */
function inShownOrder(rounds: readonly AttachmentRound[]): Attachment[] {
  return rounds.flatMap(({ attachments }) => [
    ...attachments.filter(({ kind }) => kind === "image"),
    ...attachments.filter(({ kind }) => kind !== "image"),
  ]);
}

/**
 * Select, beside Add: starts picking Attachments to remove. Shown only when there are
 * Attachments; disabled, saying why, when none was added by the signed-in user.
 */
export function SelectButton({
  attachments,
  onSelect,
}: {
  readonly attachments: readonly Attachment[] | undefined;
  readonly onSelect: () => void;
}): ReactNode {
  const authors = useAttachmentAuthors();
  if (!attachments?.length) return null;
  const select = (disabled: boolean): ReactNode => (
    <Button
      size="sm"
      variant="ghost"
      iconLeft={<Icon name="list-checks" size={14} />}
      disabled={disabled}
      onClick={onSelect}
    >
      Select
    </Button>
  );
  return attachments.some(authors.isYours) ? (
    <Tooltip content="Pick Attachments you added, to remove them">{select(false)}</Tooltip>
  ) : (
    <Tooltip
      focusable
      content={
        <>
          None of these was added by you
          <small className="tooltip-sub">
            Only the user who added an Attachment can remove it.
          </small>
        </>
      }
    >
      {select(true)}
    </Tooltip>
  );
}

/**
 * A record's Attachments, the gallery of a selection while `selection` is set: its bar, the
 * Attachments the signed-in user added to pick (Shift picks a run), and the confirmation window
 * Remove opens.
 */
export function SelectableAttachments({
  owner,
  rounds,
  selection,
  onSelection,
}: {
  readonly owner: AttachmentOwner;
  readonly rounds: readonly AttachmentRound[];
  /** What is picked; undefined while the list isn't a selection. */
  readonly selection: AttachmentSelection | undefined;
  readonly onSelection: (selection: AttachmentSelection | undefined) => void;
}): ReactNode {
  const authors = useAttachmentAuthors();
  const [removing, setRemoving] = useState(false);
  const shown = inShownOrder(rounds);
  const yours = shown.filter(authors.isYours).map(({ id }) => id);
  const ownerWord = OWNER_WORDS[owner.kind];
  const gallery = (
    <AttachmentGallery
      rounds={rounds}
      removal={{ owner: ownerWord }}
      {...(selection && {
        selection: {
          picked: selection.picked,
          onPick: (id, shift) => onSelection(pressAttachment(selection, yours, id, shift)),
        },
      })}
    />
  );
  if (!selection) return gallery;
  const picked = pickedAmong(selection, yours);
  return (
    <>
      <SelectionBar
        selection={selection}
        yours={yours}
        total={shown.length}
        onSelection={onSelection}
        onRemove={() => setRemoving(true)}
      />
      {gallery}
      {removing && (
        <RemoveAttachmentsDialog
          attachments={shown.filter(({ id }) => picked.includes(id))}
          ownerWord={ownerWord}
          onClose={() => setRemoving(false)}
          onRemoved={() => {
            setRemoving(false);
            onSelection(undefined);
          }}
        />
      )}
    </>
  );
}

/** The selection bar: select all yours, how many are picked, Remove and Cancel. */
function SelectionBar({
  selection,
  yours,
  total,
  onSelection,
  onRemove,
}: {
  readonly selection: AttachmentSelection;
  readonly yours: readonly string[];
  readonly total: number;
  readonly onSelection: (selection: AttachmentSelection | undefined) => void;
  readonly onRemove: () => void;
}): ReactNode {
  const bar = useRef<HTMLDivElement>(null);
  // Esc leaves the selection, unless a window or a menu is over the page.
  useCloseOnEscape(true, () => onSelection(undefined), bar);
  const mark = pickedMark(selection, yours);
  const count = pickedAmong(selection, yours).length;
  const remove = (
    <Button
      size="sm"
      variant="danger"
      iconLeft={<Icon name="trash-2" size={14} />}
      disabled={count === 0}
      onClick={onRemove}
    >
      Remove
    </Button>
  );
  return (
    <div
      ref={bar}
      className="attachment-selection-bar"
      role="toolbar"
      aria-label="Selected Attachments"
    >
      <Checkbox
        checked={mark === true}
        indeterminate={mark === "mixed"}
        label={
          <>
            Select all yours
            <small className="attachment-selection-of">
              {" "}
              · {yours.length} of {total}
            </small>
          </>
        }
        onChange={() => onSelection(pressAll(selection, yours))}
      />
      <span className="attachment-selection-count">{count} selected</span>
      <span className="attachment-selection-actions">
        {count === 0 ? (
          <Tooltip focusable content="Pick an Attachment you added first">
            {remove}
          </Tooltip>
        ) : (
          remove
        )}
        <Button size="sm" variant="secondary" onClick={() => onSelection(undefined)}>
          Cancel
        </Button>
      </span>
    </div>
  );
}

const SHOWN_NAMES = 4;

/**
 * The confirmation before Attachments are removed: small, Remove first and in red, Close on the
 * right, saying it is for good and what stays. All or none: a refusal shows its reason in the
 * window and removes nothing.
 */
function RemoveAttachmentsDialog({
  attachments,
  ownerWord,
  onClose,
  onRemoved,
}: {
  readonly attachments: readonly Attachment[];
  readonly ownerWord: string;
  readonly onClose: () => void;
  readonly onRemoved: () => void;
}): ReactNode {
  const removing = useRemoveAttachments();
  const one = attachments.length === 1;
  const anyFile = attachments.some(({ kind }) => kind !== "link");
  const shown = attachments.slice(0, SHOWN_NAMES);
  const more = attachments.length - shown.length;
  return (
    <Dialog
      size="small"
      title={`Remove ${one ? "1 Attachment" : `${attachments.length} Attachments`}?`}
      // Closing mid-removal would leave the user not knowing whether it happened.
      onClose={removing.isPending ? () => undefined : onClose}
      actions={
        <Button
          variant="danger"
          iconLeft={<Icon name="trash-2" size={14} />}
          loading={removing.isPending}
          onClick={() =>
            removing.mutate(
              attachments.map(({ id }) => id),
              { onSuccess: onRemoved },
            )
          }
        >
          {one ? "Remove the Attachment" : `Remove ${attachments.length} Attachments`}
        </Button>
      }
    >
      <div className="dialog-stack">
        <p className="dialog-text">
          {one ? "It leaves" : "They leave"} this {ownerWord} for everyone
          {anyFile && `, and ${one ? "its file is" : "their files are"} deleted`}. This can't be
          undone.
        </p>
        <ul className="remove-attachments-names">
          {shown.map(({ id, name }) => (
            <li key={id}>
              <span>{name}</span>
            </li>
          ))}
          {more > 0 && <li className="remove-attachments-more">and {more} more</li>}
        </ul>
        {attachments.some(({ kind }) => kind === "image") && (
          <p className="remove-attachments-kept">
            <Icon name="image-off" size={14} />
            <span>A message that carried a removed image shows “Image removed” in its place.</span>
          </p>
        )}
        <p className="remove-attachments-kept">
          <Icon name="info" size={14} />
          <span>
            The {ownerWord}'s History keeps a line for each, with its name, who removed it and when.
          </span>
        </p>
        {removing.error && (
          <RefusalAlert
            title={one ? "The Attachment wasn't removed" : "The Attachments weren't removed"}
            error={removing.error}
          />
        )}
      </div>
    </Dialog>
  );
}
