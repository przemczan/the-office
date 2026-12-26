import { queryOptions, type QueryKey } from "@tanstack/react-query";
import {
  shelfToolFolderMarksSchema,
  shelfToolsFolderSchema,
  type ChooseShelfToolsFolder,
  type ShelfToolFoldersWebEvent,
  type ShelfToolsFolder,
} from "@the-office/contracts";
import { getFromApi, sendToApi } from "./api-client.ts";
import type { EventInvalidations } from "./event-stream-provider.tsx";
import { SHELF_TOOLS, SHELF_TOOLS_OWN_FILES } from "./shelf-tools.ts";

// Below the Tool shelf's key, so a tool renamed, given another look or removed reads these again too.
const SHELF_TOOLS_FOLDER = [...SHELF_TOOLS, "tools-folder"] as const;

/** The tools' folder, which holds a folder for each tool that keeps files (spec 2.17, "The tools' folder"). */
export const shelfToolsFolderQueries = {
  /** Settings › Tool shelf: the folder, every tool's own in it, and the move of them. */
  shown: () =>
    queryOptions({
      queryKey: [...SHELF_TOOLS_FOLDER, "shown"],
      queryFn: ({ signal }) => getFromApi("/shelf-tools-folder", shelfToolsFolderSchema, signal),
    }),
  /** Which folders of the Files spaces are the tools'. */
  marks: () =>
    queryOptions({
      queryKey: [...SHELF_TOOLS_FOLDER, "marks"],
      queryFn: ({ signal }) =>
        getFromApi("/shelf-tools-folder/marks", shelfToolFolderMarksSchema, signal),
    }),
};

/**
 * What a change in a Files space may change of the tools' folders: where each is, how much it holds
 * and what is wrong with it.
 */
export const SHELF_TOOL_FOLDER_READS: readonly QueryKey[] = [
  SHELF_TOOLS_OWN_FILES,
  shelfToolsFolderQueries.shown().queryKey,
];

/** Refused, with nothing changed, unless both the old and the new storage answer. */
export function chooseShelfToolsFolder(choice: ChooseShelfToolsFolder): Promise<ShelfToolsFolder> {
  return sendToApi("PUT", "/shelf-tools-folder", choice, shelfToolsFolderSchema);
}

/** Move the rest: tries again the folders the last move left where they were. */
export function moveTheRestOfShelfToolFolders(): Promise<ShelfToolsFolder> {
  return sendToApi("POST", "/shelf-tools-folder/move-the-rest", {}, shelfToolsFolderSchema);
}

/** The folders not moved yet stay where they are. */
export function cancelShelfToolFoldersMove(): Promise<ShelfToolsFolder> {
  return sendToApi("POST", "/shelf-tools-folder/cancel-move", {}, shelfToolsFolderSchema);
}

/** Tries again to remove what a failed copy left at the new place. */
export function removeShelfToolLeftover(leftoverId: string): Promise<ShelfToolsFolder> {
  return sendToApi(
    "POST",
    `/shelf-tools-folder/leftovers/${encodeURIComponent(leftoverId)}/remove`,
    {},
    shelfToolsFolderSchema,
  );
}

export const shelfToolFoldersEventInvalidations: Readonly<
  Record<ShelfToolFoldersWebEvent["type"], EventInvalidations[string]>
> = {
  // The tools' own Files cards with it.
  "shelf-tool.folders-changed": () => [SHELF_TOOLS],
};
