import type { AttachmentOwner } from "../domain/attachment.js";
import type { Author } from "../domain/author.js";
import type { FilesSpaceAddress } from "../domain/files-space-links.js";

/** What a Files space link is attached to: an Idea, an Initiative or a Task, never a Thread. */
export type FilesSpaceLinkOwner = Exclude<AttachmentOwner, { readonly kind: "thread" }>;

/** A Files space link Attachment (spec §2.1.2, "Files space link"): ids alone, no path. */
export interface FilesSpaceLinkRecord extends FilesSpaceAddress {
  readonly id: string;
  readonly owner: FilesSpaceLinkOwner;
  readonly addedBy: Author;
  readonly addedAt: Date;
}

/** Work's `files_space_links`. */
export abstract class FilesSpaceLinkRepository {
  abstract add(links: readonly FilesSpaceLinkRecord[]): Promise<void>;

  /** The owner's links, oldest first. */
  abstract ofOwner(owner: FilesSpaceLinkOwner): Promise<readonly FilesSpaceLinkRecord[]>;

  /** The links among `ids`; an id that is no link is left out. */
  abstract byIds(ids: readonly string[]): Promise<readonly FilesSpaceLinkRecord[]>;

  /** The files and folders users (never an Agent) linked to any of `owners`, each once. */
  abstract userLinksOf(
    owners: readonly FilesSpaceLinkOwner[],
  ): Promise<readonly FilesSpaceAddress[]>;

  /**
   * Every link to any of `entryIds`, oldest first, by the entry's id alone: a move to another Files
   * space keeps it, and the link follows.
   */
  abstract linking(entryIds: readonly string[]): Promise<readonly FilesSpaceLinkRecord[]>;
}
