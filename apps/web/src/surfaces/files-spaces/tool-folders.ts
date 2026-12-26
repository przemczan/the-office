import { useQueries, useQuery } from "@tanstack/react-query";
import type { FilesSpaceEntry } from "@the-office/contracts";
import { filesSpaceQueries } from "../../api/files.ts";
import { shelfToolsFolderQueries } from "../../api/shelf-tools-folder.ts";

/** What a folder is to the Tool shelf's tools: the folder that holds theirs, or one tool's own. */
export type ToolFolder =
  { readonly kind: "tools-folder" } | { readonly kind: "tool"; readonly toolName: string };

const NO_TOOL_FOLDERS: ReadonlyMap<string, ToolFolder> = new Map();

/** A Files space's folders that are the tools', by their id; none until read. */
export function useToolFolders(filesSpaceId: string): ReadonlyMap<string, ToolFolder> {
  return (
    useQuery({
      ...shelfToolsFolderQueries.marks(),
      select: ({ toolsFolder, tools }) =>
        new Map<string, ToolFolder>([
          ...tools
            .filter((tool) => tool.filesSpaceId === filesSpaceId)
            .map(({ folderId, name }) => [folderId, { kind: "tool", toolName: name }] as const),
          ...(toolsFolder?.filesSpaceId === filesSpaceId
            ? [[toolsFolder.folderId, { kind: "tools-folder" }] as const]
            : []),
        ]),
    }).data ?? NO_TOOL_FOLDERS
  );
}

/**
 * The tools that keep their files in any of these entries: a tool folder among them, or one deeper
 * down in a folder among them, which its own page's ancestors tell. `reading` until all are known.
 */
export function useToolsKeptIn(
  filesSpaceId: string,
  entries: readonly FilesSpaceEntry[],
): { readonly toolNames: readonly string[]; readonly reading: boolean } {
  const folderIds = new Set(entries.filter(({ kind }) => kind === "folder").map(({ id }) => id));
  const marks = useQuery({ ...shelfToolsFolderQueries.marks(), enabled: folderIds.size > 0 });
  const tools = (marks.data?.tools ?? []).filter((tool) => tool.filesSpaceId === filesSpaceId);
  const pages = useQueries({
    queries: tools.map((tool) => ({
      ...filesSpaceQueries.entry(filesSpaceId, tool.folderId),
      enabled: folderIds.size > 0 && !folderIds.has(tool.folderId),
    })),
  });
  const keptIn = tools.filter(
    (tool, at) =>
      folderIds.has(tool.folderId) ||
      pages[at]?.data?.ancestors.some(({ id }) => folderIds.has(id)) === true,
  );
  return {
    toolNames: keptIn.map(({ name }) => name),
    reading: marks.isLoading || pages.some(({ isLoading }) => isLoading),
  };
}
