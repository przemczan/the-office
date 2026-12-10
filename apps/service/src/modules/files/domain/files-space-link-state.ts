import type { ListedEntry } from "./files-space-entry.js";
import type { Unreachable } from "./files-space.js";
import type { EntryKind } from "./files-space-records.js";

/** A file or folder of a Files space by its address: the Files space's id and the entry's. */
export interface FilesSpaceAddress {
  readonly filesSpaceId: string;
  readonly entryId: string;
}

/**
 * What a link to a file or folder shows now (spec §2.17, "What a link shows"). `name` on Deleted
 * and Gone is the last one The Office knows, null when it knows none.
 */
export type LinkState =
  | { readonly state: "there"; readonly filesSpaceName: string; readonly entry: ListedEntry }
  | {
      readonly state: "in-bin";
      readonly filesSpaceName: string;
      readonly kind: EntryKind;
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
      readonly unreachable: Unreachable;
    };

/** The name a link shows: its file's or folder's now, or the last one known. */
export function linkStateName(link: LinkState): string | null {
  switch (link.state) {
    case "there":
      return link.entry.name;
    case "in-bin":
    case "deleted":
    case "gone":
      return link.name;
    case "files-space-removed":
    case "unreachable":
      return null;
  }
}

/** Why a link that isn't there can't be read, in words an Agent acts on. */
export function notThereWords(link: Exclude<LinkState, { readonly state: "there" }>): string {
  switch (link.state) {
    case "in-bin":
      return `It is in the bin of ${link.filesSpaceName}, deleted for good on ${link.deleteForGoodAt.toISOString()} unless restored.`;
    case "deleted":
      return "It was deleted for good from the bin.";
    case "gone":
      return "It is gone: moved or deleted outside The Office.";
    case "files-space-removed":
      return "Its Files space was removed.";
    case "unreachable":
      return `Its Files space ${link.filesSpaceName} is Unreachable: ${link.unreachable.error}`;
  }
}
