import type {
  Attachment,
  FilesSpaceCopyOrigin,
  FilesSpaceEntryKind,
  FilesSpaceLinkState,
} from "@the-office/contracts";
import { ENTRY_KIND_ICONS, entryKindShown } from "../files-spaces/files-space-words.ts";
import {
  filesSpaceLinkKind,
  filesSpaceWhereWords,
} from "../files-spaces/files-space-link-words.ts";

// A Files space link and a Files space copy as an Attachment shows them (spec screens/task-page.md,
// "Files space links"), and Save to a Files space (spec §2.1.2).

/** The link mark's tooltip, which tells a link from a file Attachment. */
export function linkMarkWords(kind: FilesSpaceEntryKind | undefined): string {
  if (kind === undefined) return "A link to a Files space";
  return `A link to a ${kind} in a Files space`;
}

/** The kind's icon while The Office knows what the link is to; a plain file's otherwise. */
export function filesSpaceLinkIcon(link: FilesSpaceLinkState): string {
  if (link.state === "there") return ENTRY_KIND_ICONS[entryKindShown(link.entry)];
  return filesSpaceLinkKind(link) === "folder" ? ENTRY_KIND_ICONS.folder : ENTRY_KIND_ICONS.file;
}

/** "Copied from Design docs › Specs › notes.md", under a copy's name. */
export function copiedFromWords(origin: FilesSpaceCopyOrigin): string {
  return `Copied from ${filesSpaceWhereWords(origin.filesSpaceName, origin.path)}`;
}

/** What the Remove window says of a link in place of the file part. */
export function staysInFilesSpaceWords(kind: FilesSpaceEntryKind | undefined): string {
  return kind === "folder"
    ? "The folder stays in its Files space."
    : "The file stays in its Files space.";
}

/**
 * What the Remove window says of the Attachments it removes (spec screens/task-page.md, "Attachments
 * tab"): they leave the record, an uploaded file is deleted, and a link's file or folder stays in
 * its Files space, which says "linked" beside uploaded ones.
 */
export function removeAttachmentsWords(
  ownerWord: string,
  attachments: readonly Attachment[],
): string {
  const one = attachments.length === 1;
  const uploaded = attachments.filter(({ kind }) => kind !== "link" && kind !== "files-space-link");
  const links = attachments.flatMap((attachment) =>
    attachment.kind === "files-space-link" ? [attachment.link] : [],
  );
  const leave = `${one ? "It leaves" : "They leave"} this ${ownerWord} for everyone`;
  const deleted =
    uploaded.length === 0 ? "" : `, and ${deletedWords(one, uploaded.length, links.length > 0)}`;
  const stays = links.length === 0 ? "" : ` ${linksStayWords(links, uploaded.length > 0)}`;
  return `${leave}${deleted}.${stays} This can't be undone.`;
}

function deletedWords(one: boolean, uploaded: number, withLinks: boolean): string {
  if (one) return "its file is deleted";
  if (!withLinks) return "their files are deleted";
  return uploaded === 1 ? "the uploaded file is deleted" : "the uploaded files are deleted";
}

/** "The file stays in its Files space.", "The linked folders stay in their Files spaces." and so on. */
function linksStayWords(links: readonly FilesSpaceLinkState[], besideUploaded: boolean): string {
  const kinds = new Set(links.map((link) => filesSpaceLinkKind(link) ?? "file"));
  const linked = besideUploaded ? "linked " : "";
  if (links.length === 1) {
    return `The ${linked}${kinds.has("folder") ? "folder" : "file"} stays in its Files space.`;
  }
  const what = kinds.size > 1 ? "files and folders" : kinds.has("folder") ? "folders" : "files";
  return `The ${linked}${what} stay in their Files spaces.`;
}

export const SAVE_TO_FILES_SPACE = "Save to a Files space";
