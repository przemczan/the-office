import type { Readable } from "node:stream";
import type { CopyOrigin } from "../domain/attachment.js";
import type { FilesSpaceAddress, FilesSpaceLinkState } from "../domain/files-space-links.js";

/** A file of a Files space as Attach a copy takes it (spec §2.1.2, "Attach a copy"). */
export interface FilesSpaceFileCopy {
  readonly name: string;
  readonly mediaType: string;
  /** In bytes, as the index knows it, checked against the Attachment size limit before reading. */
  readonly size: number;
  readonly origin: CopyOrigin;
  /** The file's bytes, streamed from its storage. */
  open(): Promise<Readable>;
}

/**
 * A folder as an Agent reads it through a link or a Mention (spec §2.17, "Folder link listing"):
 * its first entries and how many more, when the session's Read files allows it; otherwise its name
 * and why it can't be read.
 */
export type FolderReading =
  | {
      readonly readable: true;
      readonly name: string;
      readonly path: string;
      readonly filesSpaceName: string;
      readonly entries: readonly {
        readonly entryId: string;
        readonly name: string;
        readonly kind: "file" | "folder";
        readonly size: number;
      }[];
      /** How many entries are left out past the limit. */
      readonly more: number;
    }
  | { readonly readable: false; readonly name: string | null; readonly why: string };

/**
 * The Files spaces' files and folders as Work reads them (spec §5.3, "Files is reached through
 * ports of the reader's own"): Files fills it through the composition root's registration, since
 * Work and Files never import each other.
 */
export interface FilesSpaceEntrySource {
  /** Each address's state now, in the order asked. */
  statesOf(addresses: readonly FilesSpaceAddress[]): Promise<readonly FilesSpaceLinkState[]>;
  /** A file there now, to copy; throws, in words for the user, for a folder or one not there. */
  copyOf(address: FilesSpaceAddress): Promise<FilesSpaceFileCopy>;
  /** A folder's first `limit` entries for an Agent's session, ruled by its Read files. */
  readFolder(sessionId: string, address: FilesSpaceAddress, limit: number): Promise<FolderReading>;
}
