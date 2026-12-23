import { useQuery } from "@tanstack/react-query";
import { Alert } from "@the-office/ui";
import { useRef, type ReactNode } from "react";
import { projectQueries } from "../../../api/projects.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { RepositoryTree } from "./repository-tree.tsx";
import "./repository-files.css";

/** A file picked in the browser: its path in the repository, and the commit it was seen at. */
export interface RepositoryFile {
  readonly path: string;
  readonly commit: string;
}

interface RepositoryFileBrowserProps {
  readonly projectId: string;
  /** Only files with these extensions show; none shows every file. Folders always show. */
  readonly extensions: readonly string[];
  /** The folder it opens unfolded at, "" for none; of a missing one, the folders still there. */
  readonly startFolder: string;
  readonly selected: RepositoryFile | null;
  readonly onSelect: (file: RepositoryFile) => void;
}

/**
 * The files committed on a Project's base branch, as the Files section's tree. The base branch is
 * fetched as it opens, and every folder is then read from that one commit.
 */
export function RepositoryFileBrowser({
  projectId,
  extensions,
  startFolder,
  selected,
  onSelect,
}: RepositoryFileBrowserProps): ReactNode {
  const treeBox = useRef<HTMLDivElement>(null);
  const fetched = useQuery(projectQueries.baseBranchFetch(projectId));
  // Only the tree's box: scrollIntoView would scroll the window too.
  const scrollTo = (item: HTMLElement): void => {
    const box = treeBox.current;
    if (box === null) return;
    box.scrollTop += item.getBoundingClientRect().top - box.getBoundingClientRect().top;
  };
  return (
    <div className="repository-file-browser">
      {fetched.error && (
        <RefusalAlert title="The base branch can't be read" error={fetched.error} />
      )}
      {fetched.isPending && <p className="dialog-text">Fetching the base branch…</p>}
      {fetched.data && (
        <>
          {fetched.data.fetchProblem !== null && (
            <Alert tone="warning" title="Showing the last commit known on this workstation">
              The base branch couldn't be fetched, so newer commits may be missing:{" "}
              {fetched.data.fetchProblem}
            </Alert>
          )}
          <div ref={treeBox} className="repository-file-tree">
            <RepositoryTree
              projectId={projectId}
              commit={fetched.data.commit}
              label="Files on the base branch"
              extensions={extensions}
              selected={selected?.path ?? ""}
              reveal={startFolder}
              onRevealed={scrollTo}
              emptyDescription="A file shows here once it is committed on the base branch."
              onSelect={(path, kind) => {
                if (kind === "file") onSelect({ path, commit: fetched.data.commit });
              }}
            />
          </div>
        </>
      )}
    </div>
  );
}
