import { useQuery } from "@tanstack/react-query";
import type { FilesSpaceEntry } from "@the-office/contracts";
import { filesSpaceQueries } from "../../api/files.ts";
import { shelfToolsFolderQueries } from "../../api/shelf-tools-folder.ts";

/**
 * Whether a file lies in a tool's own folder, at any depth, so its HTML shows as text (spec 2.17,
 * "Preview"): a script in it could carry out what the tool read. Undefined until it is known, and
 * true where that can't be read.
 */
export function useLiesInToolFolder(
  entry: Pick<FilesSpaceEntry, "filesSpaceId" | "id">,
): boolean | undefined {
  const marks = useQuery(shelfToolsFolderQueries.marks());
  const page = useQuery(filesSpaceQueries.entry(entry.filesSpaceId, entry.id));
  if (marks.data && page.data) {
    const toolFolders = new Set(marks.data.tools.map(({ folderId }) => folderId));
    return page.data.ancestors.some(({ id }) => toolFolders.has(id));
  }
  return marks.error || page.error ? true : undefined;
}
