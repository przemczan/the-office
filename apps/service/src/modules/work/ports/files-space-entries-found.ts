/**
 * A file or folder of a Files space the top bar's search found by its name (spec §2.17, "Search"),
 * as Work reads it: what its icon and its "<Files space> › <folder path>" line show.
 */
export interface FilesSpaceEntryFound {
  readonly id: string;
  readonly filesSpaceId: string;
  readonly filesSpaceName: string;
  readonly kind: "file" | "folder";
  /** Null for a folder. */
  readonly mediaType: string | null;
  /** Whether a file is a text file; null for a folder. */
  readonly text: boolean | null;
  readonly name: string;
  /** The folder it is in, from the root; "" for the root. */
  readonly folderPath: string;
}

/**
 * The Files spaces' search by name as Work reads it (spec §5.3, "Files is reached through ports of
 * the reader's own"): Files fills it through the composition root's registration, since Work and
 * Files never import each other.
 */
export interface FilesSpaceEntriesFoundSource {
  /** Every Files space's files and folders whose name `query` matches, best match first. */
  byName(query: string): Promise<readonly FilesSpaceEntryFound[]>;
}
