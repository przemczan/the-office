import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { shelfToolQueries } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { filesSpaceWhereWords } from "../../shell/files-spaces/files-space-link-words.ts";
import { filesTroubleTitle } from "./own-folder-words.ts";

/** Under the tool's Files setting: a link to its folder, and what keeps it from its files. */
export function WhereItsFilesAre({ toolId }: { readonly toolId: string }): ReactNode {
  const { data, error } = useQuery(shelfToolQueries.ownFiles(toolId));
  if (error && !data) return <RefusalAlert title="Its folder can't be read" error={error} />;
  if (!data) return null;
  const { folder, trouble } = data;
  return (
    <>
      {folder && folder.path !== null && (
        <p>
          Its folder:{" "}
          <Link
            to="/files-spaces/$filesSpaceId/folders/$folderId"
            params={{ filesSpaceId: folder.filesSpaceId, folderId: folder.folderId }}
          >
            {filesSpaceWhereWords(folder.filesSpaceName, folder.path)}
          </Link>
        </p>
      )}
      {trouble && (
        <p>
          {filesTroubleTitle(trouble)}.{" "}
          {trouble.kind === "not-set" ? (
            <Link to="/settings/tool-shelf">Choose one in Settings</Link>
          ) : (
            <Link to="/tools/$toolId/data" params={{ toolId }}>
              See its Data tab
            </Link>
          )}
        </p>
      )}
    </>
  );
}
