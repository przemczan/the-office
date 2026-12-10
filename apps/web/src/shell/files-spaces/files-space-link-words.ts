import type { FilesSpaceEntryKind, FilesSpaceLinkState } from "@the-office/contracts";
import { dayOf } from "../time.ts";
import { itemCountWords } from "./files-space-words.ts";

// What a link to a file or folder of a Files space shows (spec §2.17, "What a link shows"), as a
// Mention's chip and a Files space link Attachment show it.

/** "Design docs › Specs › 2026", a path as a link's tooltip shows it; the Files space's name for its root. */
export function filesSpaceWhereWords(filesSpaceName: string, path: string): string {
  return path === "" ? filesSpaceName : `${filesSpaceName} › ${path.replaceAll("/", " › ")}`;
}

/** The folder a file or folder is in, from its path: "" for one in the root. */
export function folderPathOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
}

/** The state a link shows in place of opening; undefined while its file or folder is there. */
export function filesSpaceLinkStateWords(
  link: FilesSpaceLinkState,
  now: Date = new Date(),
): string | undefined {
  switch (link.state) {
    case "there":
      return undefined;
    case "in-bin":
      return `In the bin until ${dayOf(link.deleteForGoodAt, now)}`;
    case "deleted":
      return "Deleted";
    case "gone":
      return "Gone";
    case "files-space-removed":
      return "Files space removed";
    case "unreachable":
      return "Unreachable";
  }
}

/** The name a link shows, as The Office last knew it; undefined when it knows none. */
export function filesSpaceLinkName(link: FilesSpaceLinkState): string | undefined {
  switch (link.state) {
    case "there":
      return link.entry.name;
    case "in-bin":
      return link.name;
    case "deleted":
    case "gone":
      return link.name ?? undefined;
    case "files-space-removed":
    case "unreachable":
      return undefined;
  }
}

/** Whether the link is to a folder, where The Office still knows; undefined where it doesn't. */
export function filesSpaceLinkKind(link: FilesSpaceLinkState): FilesSpaceEntryKind | undefined {
  if (link.state === "there") return link.entry.kind;
  if (link.state === "in-bin") return link.kind;
  return undefined;
}

/**
 * A link's tooltip: where it is ("<Files space> › <path>"), where it was while in the bin, or the
 * storage's error while its Files space is Unreachable; undefined where there is nothing to add.
 */
export function filesSpaceLinkTooltip(link: FilesSpaceLinkState): string | undefined {
  switch (link.state) {
    case "there":
      return filesSpaceWhereWords(link.filesSpaceName, link.entry.path);
    case "in-bin":
      return filesSpaceWhereWords(link.filesSpaceName, link.wasAt);
    case "unreachable":
      return `${link.filesSpaceName}: ${link.unreachable.error}`;
    case "deleted":
    case "gone":
    case "files-space-removed":
      return undefined;
  }
}

/** A folder link's "12 items"; undefined for a file or a folder no longer there. */
export function filesSpaceLinkItemCount(link: FilesSpaceLinkState): string | undefined {
  if (link.state !== "there" || link.entry.kind !== "folder") return undefined;
  return itemCountWords(link.entry.itemCount ?? 0);
}

/** What an Unreachable link offers, reading its state again. */
export const TRY_AGAIN = "Try again";
