import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import type {
  ShelfTool,
  ShelfToolCallOutcome,
  ShelfToolCallRefusalCode,
  ShelfToolCallRefused,
} from "@the-office/contracts";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ApiError } from "../../api/api-client.ts";
import { fileContentUrl, filesSpaceQueries } from "../../api/files.ts";
import { readShelfToolFileToOpen } from "../../api/shelf-tools.ts";
import {
  linkWindowKindOf,
  type LinkedFile,
  type LinkWindowKind,
} from "../../shell/attachments/files-space-link-window.tsx";

/** A file of the tool's own folder, open over it. */
export interface OpenedFile {
  readonly file: LinkedFile;
  readonly kind: LinkWindowKind;
  /** Whether its text shows as it is, with no script and no link in it working. */
  readonly inert: boolean;
}

/**
 * Opens a file of the tool's own folder as a Files space opens one (spec 2.17, "Preview"): in its
 * window, or as a download where it has none.
 */
export function useOpenedFile({ id: toolId, sites }: ShelfTool): {
  readonly opened: OpenedFile | undefined;
  /** Stays the same function, and answers the tool only whether it opened. */
  readonly openFile: (path: string) => Promise<ShelfToolCallOutcome>;
  readonly closeFile: () => void;
} {
  const queryClient = useQueryClient();
  const [opened, setOpened] = useState<OpenedFile>();
  // As it is at the press: a tool may be held to its sites while it is open.
  const held = useRef(sites !== null);
  useLayoutEffect(() => {
    held.current = sites !== null;
  }, [sites]);
  const openFile = useCallback(
    async (path: string): Promise<ShelfToolCallOutcome> => {
      const found = await fileAt(queryClient, toolId, path);
      if ("refusal" in found) return found;
      const kind = linkWindowKindOf(found.entry);
      if (kind === undefined) download(found);
      // A tool writes its files itself, and a script or a link in one leads past the tool's sites.
      else if (held.current) {
        setOpened({ file: found, kind: kind === "html" ? "text" : kind, inert: true });
      } else setOpened({ file: found, kind, inert: false });
      return { answer: null };
    },
    [queryClient, toolId],
  );
  const closeFile = useCallback(() => setOpened(undefined), []);
  return { opened, openFile, closeFile };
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
    if (!(error instanceof ApiError)) throw error;
    return refused("no-answer", error.message);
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
