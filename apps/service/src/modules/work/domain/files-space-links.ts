// The words of Work's Files space links (spec §2.17, "Linking files and folders"), as its tables
// keep them: text with no CHECK, so a later value needs no contracting migration.

/** The text of a record that can mention a file or folder. */
export type MentioningRecordKind =
  "description" | "idea-notes" | "initiative-outcome" | "plan" | "handover-note";

/** The work whose History shows an Agent's changes (spec §2.17, "Changes on the work's History"). */
export type ChangedWorkKind = "task" | "initiative";

/** One change an Agent made in a Files space, the file it changed by its link's address. */
export interface FilesSpaceWorkChange {
  readonly change: string;
  readonly filesSpaceId: string;
  readonly entryId: string | null;
  readonly path: string | null;
  readonly toPath: string | null;
}

/** A file or folder of a Files space by its address: the Files space's id and the entry's. */
export interface FilesSpaceAddress {
  readonly filesSpaceId: string;
  readonly entryId: string;
}

/** A file or folder as a link shows it while it is there. */
export interface LinkedEntry extends FilesSpaceAddress {
  readonly name: string;
  readonly path: string;
  readonly kind: "file" | "folder";
  readonly size: number;
  readonly modifiedAt: Date | null;
  readonly changeTag: string | null;
  readonly mediaType: string | null;
  readonly text: boolean | null;
  readonly nameProblems: readonly string[];
  /** How many files and folders a folder holds; null for a file. */
  readonly itemCount: number | null;
}

/**
 * What a link shows (spec §2.17, "What a link shows"), resolved live by Files. `name` on Deleted
 * and Gone is the last one The Office knew, null when it knows none.
 */
export type FilesSpaceLinkState =
  | { readonly state: "there"; readonly filesSpaceName: string; readonly entry: LinkedEntry }
  | {
      readonly state: "in-bin";
      readonly filesSpaceName: string;
      readonly kind: "file" | "folder";
      readonly name: string;
      readonly wasAt: string;
      readonly deleteForGoodAt: Date;
    }
  | { readonly state: "deleted"; readonly name: string | null }
  | { readonly state: "gone"; readonly name: string | null }
  | { readonly state: "files-space-removed" }
  | {
      readonly state: "unreachable";
      readonly filesSpaceName: string;
      readonly unreachable: { readonly error: string; readonly since: Date };
    };

/** The name a link shows: its file's or folder's now, or the last one known. */
export function linkName(state: FilesSpaceLinkState): string | null {
  switch (state.state) {
    case "there":
      return state.entry.name;
    case "in-bin":
    case "deleted":
    case "gone":
      return state.name;
    case "files-space-removed":
    case "unreachable":
      return null;
  }
}

/**
 * A change an Agent's session made in a Files space for the work (spec §2.17, "Changes on the
 * work's History"), as Files notices it through the composition root. A user's own change and a
 * chat's never come.
 */
export interface FilesSpaceChangeNotice {
  readonly work: { readonly kind: ChangedWorkKind; readonly id: string };
  /** The Thread whose session made it: a Stage Thread, or another Thread on the work. */
  readonly threadId: string;
  /** The person, by their Role's key. */
  readonly roleKey: string;
  readonly change: FilesSpaceWorkChange;
  readonly at: Date;
}
