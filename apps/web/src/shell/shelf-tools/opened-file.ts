import type { QueryClient } from "@tanstack/react-query";
import type { ShelfToolCallRefusalCode, ShelfToolCallRefused } from "@the-office/contracts";
import { ApiError, UnreadableAnswer } from "../../api/api-client.ts";
import { fileContentUrl, filesSpaceQueries } from "../../api/files.ts";
import { readShelfToolFileToOpen } from "../../api/shelf-tools.ts";
import {
  linkWindowKindOf,
  type LinkedFile,
  type LinkWindowKind,
} from "../attachments/files-space-link-window.tsx";

/** A file of the tool's own folder, open over it. */
export interface OpenedFile {
  readonly file: LinkedFile;
  readonly kind: LinkWindowKind;
  /** Whether its text shows as it is, with no script and no link in it working. */
  readonly inert: boolean;
}

/**
 * Opens a file of the tool's own folder as a Files space opens one (spec 2.17, "Preview"): answers
 * what its window shows, undefined where it has none and is downloaded instead, or why it doesn't open.
 */
export async function openFileOfTool(
  queryClient: QueryClient,
  toolId: string,
  path: string,
  /** Read as the file is there: a tool may be held to its sites meanwhile. */
  isHeldToSites: () => boolean,
): Promise<{ readonly window: OpenedFile | undefined } | ShelfToolCallRefused> {
  const found = await fileAt(queryClient, toolId, path);
  if ("refusal" in found) return found;
  const kind = linkWindowKindOf(found.entry);
  if (kind === undefined) {
    download(found);
    return { window: undefined };
  }
  // A tool writes its files itself, and a script or a link in one leads past the tool's sites.
  if (isHeldToSites()) {
    return { window: { file: found, kind: kind === "html" ? "text" : kind, inert: true } };
  }
  return { window: { file: found, kind, inert: false } };
}

async function fileAt(
  queryClient: QueryClient,
  toolId: string,
  path: string,
): Promise<LinkedFile | ShelfToolCallRefused> {
  try {
    const toOpen = await readShelfToolFileToOpen(toolId, path);
    if ("refusal" in toOpen) return toOpen;
    const { filesSpaceId, entryId } = toOpen;
    // Read afresh, as the tool may have written the file just before.
    const link = await queryClient.fetchQuery({
      ...filesSpaceQueries.linkState(filesSpaceId, entryId),
      staleTime: 0,
    });
    switch (link.state) {
      case "there":
        return { attachmentId: entryId, filesSpaceName: link.filesSpaceName, entry: link.entry };
      case "unreachable":
        return refused("files-unreachable", `${link.filesSpaceName} can't be reached.`);
      default:
        return refused("changed-since", `There is no file at ${path}.`);
    }
  } catch (error) {
    // Any other failure is the browser's own, such as a lost connection, in words no user would know.
    const inOurWords = error instanceof ApiError || error instanceof UnreadableAnswer;
    return refused("no-answer", inOurWords ? error.message : "The Office didn't answer.");
  }
}

function refused(code: ShelfToolCallRefusalCode, message: string): ShelfToolCallRefused {
  return { refusal: { code, message } };
}

function download({ entry }: LinkedFile): void {
  const link = document.createElement("a");
  link.href = fileContentUrl(entry.filesSpaceId, entry.id, { download: true });
  link.download = entry.name;
  link.click();
}
