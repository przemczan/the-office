/** What a record's Attachments have picked to remove (spec screens/task-page.md, Attachments). */
export interface AttachmentSelection {
  readonly picked: ReadonlySet<string>;
  /** The Attachment pressed last, where a Shift-press's run starts. */
  readonly anchor: string | undefined;
}

export const NOTHING_PICKED: AttachmentSelection = { picked: new Set(), anchor: undefined };

/** What the gallery needs to show a selection: what is picked, and a press on one of yours. */
export interface AttachmentPicking {
  readonly picked: ReadonlySet<string>;
  readonly onPick: (id: string, shift: boolean) => void;
}

/**
 * A press on an Attachment picks it or clears it. With Shift, from the one pressed last to this
 * one every Attachment of yours takes what this one takes after the press. `yours` are the ids of
 * the Attachments that can be picked, in the order they are shown.
 */
export function pressAttachment(
  selection: AttachmentSelection,
  yours: readonly string[],
  id: string,
  shift: boolean,
): AttachmentSelection {
  if (!yours.includes(id)) return selection;
  const picked = new Set(selection.picked);
  const on = !picked.has(id);
  const from = selection.anchor === undefined ? -1 : yours.indexOf(selection.anchor);
  let ids = [id];
  if (shift && from !== -1) {
    const [first, last] = [from, yours.indexOf(id)].toSorted((x, y) => x - y) as [number, number];
    ids = yours.slice(first, last + 1);
  }
  for (const each of ids) {
    if (on) picked.add(each);
    else picked.delete(each);
  }
  return { picked, anchor: id };
}

/** What is picked among the Attachments of yours now: one removed elsewhere since drops out. */
export function pickedAmong(selection: AttachmentSelection, yours: readonly string[]): string[] {
  return yours.filter((id) => selection.picked.has(id));
}

/** The bar's box: nothing, every Attachment of yours, or some of them. */
export function pickedMark(
  selection: AttachmentSelection,
  yours: readonly string[],
): false | true | "mixed" {
  const count = pickedAmong(selection, yours).length;
  if (count === 0) return false;
  return count === yours.length ? true : "mixed";
}

/** The bar's box pressed: every Attachment of yours, or none when they all are picked. */
export function pressAll(
  selection: AttachmentSelection,
  yours: readonly string[],
): AttachmentSelection {
  if (pickedMark(selection, yours) === true) return NOTHING_PICKED;
  return { picked: new Set(yours), anchor: selection.anchor };
}

/** How one Attachment looks and answers while the list is a selection. */
export interface AttachmentChoice {
  readonly picked: boolean;
  /** Who added it, when it isn't the signed-in user's: it is dimmed and can't be picked. */
  readonly lockedBy: string | undefined;
  readonly onPick: (shift: boolean) => void;
}
