import type { Attachment, AttachmentOwner, NewLink } from "@the-office/contracts";
import { addFile, addFilesSpaceCopies, addFilesSpaceLinks, addLink } from "../../api/work.ts";
import {
  addressesOf,
  type AttachedAs,
  type PickedEntry,
} from "../files-space-picker/files-space-picker-use.ts";

/** An Attachment the user chose, before it is added to its Idea or Task. */
export type PendingAttachment =
  | { readonly kind: "file"; readonly file: File }
  | { readonly kind: "link"; readonly link: NewLink }
  /** A file or folder picked in a Files space, attached as a Files space link or a copy. */
  | { readonly kind: "files-space"; readonly picked: PickedEntry; readonly as: AttachedAs };

/**
 * Adds it to `owner`; undefined for a Files space link the owner has already, which the service
 * leaves out of its answer (as when a lost answer is tried again): it is attached all the same.
 */
export async function attach(
  owner: AttachmentOwner,
  pending: PendingAttachment,
): Promise<Attachment | undefined> {
  if (pending.kind === "file") return addFile(owner, pending.file);
  if (pending.kind === "link") return addLink(owner, pending.link);
  if (owner.kind === "thread") throw new Error("A Thread takes no Files space link.");
  const addresses = addressesOf([pending.picked]);
  if (pending.as === "links") {
    const [added] = await addFilesSpaceLinks(owner, addresses);
    return added;
  }
  // Each copy is a new Attachment, so an empty answer means it wasn't made.
  const [copy] = await addFilesSpaceCopies(owner, addresses);
  if (copy === undefined) throw new Error(`${pending.picked.entry.name} wasn't attached.`);
  return copy;
}

/** Each pick as a pending Attachment of its own, attached as chosen in the picker. */
export function pendingPicks(
  picked: readonly PickedEntry[],
  as: AttachedAs,
): readonly PendingAttachment[] {
  return picked.map((pick): PendingAttachment => ({ kind: "files-space", picked: pick, as }));
}

/**
 * Adds each to `owner` one at a time and in order, so they list as they were chosen, calling
 * `onAttached` as each is done, a link the owner had already too. Stops at the first that can't be
 * added, leaving the rest; answers those it added.
 */
export async function attachAll(
  owner: AttachmentOwner,
  pending: readonly PendingAttachment[],
  onAttached: () => void = () => {},
): Promise<readonly Attachment[]> {
  const attached: Attachment[] = [];
  for (const attachment of pending) {
    const added = await attach(owner, attachment);
    if (added !== undefined) attached.push(added);
    onAttached();
  }
  return attached;
}

/** What the pending Attachment is called: the file's or entry's name, or the link's name or address. */
export function pendingName(pending: PendingAttachment): string {
  if (pending.kind === "file") return pending.file.name;
  if (pending.kind === "files-space") return pending.picked.entry.name;
  return pending.link.name.trim() || pending.link.url.trim();
}
