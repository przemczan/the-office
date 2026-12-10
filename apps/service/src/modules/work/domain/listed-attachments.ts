import type { Attachment, AttachmentOwner } from "./attachment.js";
import type { Author } from "./author.js";
import { linkName, type FilesSpaceAddress, type FilesSpaceLinkState } from "./files-space-links.js";

/**
 * A Files space link as an Attachment list shows it (spec §2.1.2, "Files space link"): its ids, and
 * its file's or folder's state resolved as it is read.
 */
export interface ListedFilesSpaceLink extends FilesSpaceAddress {
  readonly kind: "files-space-link";
  readonly id: string;
  readonly owner: AttachmentOwner;
  /** Its file's or folder's name now, or the last one known (`linkedName`). */
  readonly name: string;
  readonly addedBy: Author;
  readonly addedAt: Date;
  readonly link: FilesSpaceLinkState;
}

/** Anything an Idea, an Initiative or a Task lists as its Attachments. */
export type ListedAttachment = Attachment | ListedFilesSpaceLink;

/** The name a link shows: `linkName`, else its Files space's words. */
export function linkedName(state: FilesSpaceLinkState): string {
  const name = linkName(state);
  if (name !== null) return name;
  switch (state.state) {
    case "unreachable":
      return `A file or folder of ${state.filesSpaceName}`;
    case "files-space-removed":
      return "A file or folder of a removed Files space";
    default:
      return "A file or folder of a Files space";
  }
}

export function listedLink(
  link: FilesSpaceAddress & {
    readonly id: string;
    readonly owner: AttachmentOwner;
    readonly addedBy: Author;
    readonly addedAt: Date;
  },
  state: FilesSpaceLinkState,
): ListedFilesSpaceLink {
  return {
    kind: "files-space-link",
    id: link.id,
    owner: link.owner,
    filesSpaceId: link.filesSpaceId,
    entryId: link.entryId,
    name: linkedName(state),
    addedBy: link.addedBy,
    addedAt: link.addedAt,
    link: state,
  };
}

/** The Attachments and the links together, in the order they were added. */
export function mergedAttachments(
  attachments: readonly Attachment[],
  links: readonly ListedFilesSpaceLink[],
): ListedAttachment[] {
  if (links.length === 0) return [...attachments];
  return [...attachments, ...links].toSorted(
    (first, second) =>
      first.addedAt.getTime() - second.addedAt.getTime() || first.id.localeCompare(second.id),
  );
}

/** What a link is and what it shows now, in a few words, as an Agent reads it. */
export function filesSpaceLinkWords({ link }: ListedFilesSpaceLink): string {
  switch (link.state) {
    case "there": {
      const { entry } = link;
      return `Files space link to a ${entry.kind}, ${entry.path || "the root folder"} in ${link.filesSpaceName}, Files space ${entry.filesSpaceId}, entry ${entry.entryId}`;
    }
    case "in-bin":
      return `Files space link to a ${link.kind} in the bin of ${link.filesSpaceName}, which was at ${link.wasAt}`;
    case "deleted":
      return "Files space link to a file or folder deleted for good";
    case "gone":
      return "Files space link to a file or folder that is gone from its Files space";
    case "files-space-removed":
      return "Files space link whose Files space was removed";
    case "unreachable":
      return `Files space link into ${link.filesSpaceName}, which can't be reached now`;
  }
}

/**
 * Why a file or folder can't be linked or copied now, its state not "there"; undefined when it is.
 */
export function notThereWords(state: FilesSpaceLinkState): string | undefined {
  switch (state.state) {
    case "there":
      return undefined;
    case "in-bin":
      return `“${state.name}” is in the bin of ${state.filesSpaceName}; restore it first.`;
    case "deleted":
    case "gone":
      return `${state.name === null ? "A file or folder" : `“${state.name}”`} is no longer in its Files space.`;
    case "files-space-removed":
      return "A file or folder asked for is of a Files space that was removed, or none.";
    case "unreachable":
      return `${state.filesSpaceName} can't be reached now: ${state.unreachable.error}`;
  }
}

/** Each address once, in the order first given. */
export function uniqueAddresses<Address extends FilesSpaceAddress>(
  addresses: readonly Address[],
): Address[] {
  const seen = new Set<string>();
  return addresses.filter(({ filesSpaceId, entryId }) => {
    const key = `${filesSpaceId}/${entryId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function sameAddress(first: FilesSpaceAddress, second: FilesSpaceAddress): boolean {
  return first.filesSpaceId === second.filesSpaceId && first.entryId === second.entryId;
}
