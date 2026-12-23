import { Button, Dialog, EmptyState } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { folderOf, nameOf } from "../../../shell/repository-files/repository-files-words.ts";
import { FileContents, filesAddress, type RepositoryFileLinks } from "../file-preview.tsx";
import { lastFolder, rememberFolder } from "./last-folder.ts";
import { RepositoryFileBrowser, type RepositoryFile } from "./repository-file-browser.tsx";

/**
 * The window to pick one file committed on a Project's base branch, the file selected previewed
 * beside the tree; the caller closes it after a pick. It opens with the folder of the Project's
 * last chosen file unfolded.
 */
export function RepositoryFileWindow({
  projectId,
  title,
  extensions,
  onPick,
  onClose,
}: {
  readonly projectId: string;
  readonly title: string;
  /** Only files with these extensions show; none shows every file. */
  readonly extensions: readonly string[];
  readonly onPick: (file: RepositoryFile) => void;
  readonly onClose: () => void;
}): ReactNode {
  const [startFolder] = useState(() => lastFolder(projectId));
  const [selected, setSelected] = useState<RepositoryFile | null>(null);
  return (
    <Dialog
      size="large"
      title={title}
      unsavedChanges={selected !== null}
      onClose={onClose}
      actions={
        <Button
          disabled={selected === null}
          title={selected === null ? "Select a file in the tree first." : undefined}
          onClick={() => {
            if (selected === null) return;
            rememberFolder(projectId, folderOf(selected.path));
            onPick(selected);
          }}
        >
          Choose file
        </Button>
      }
    >
      <div className="repository-file-window">
        <RepositoryFileBrowser
          projectId={projectId}
          extensions={extensions}
          startFolder={startFolder}
          selected={selected}
          onSelect={setSelected}
        />
        <section className="repository-file-preview" aria-label="Preview">
          <SelectedFile projectId={projectId} file={selected} />
        </section>
      </div>
    </Dialog>
  );
}

function SelectedFile({
  projectId,
  file,
}: {
  readonly projectId: string;
  readonly file: RepositoryFile | null;
}): ReactNode {
  // The window picks a file, so a link opens the base branch's Files section in another tab.
  const links: RepositoryFileLinks = {
    addressOf: (linked) => filesAddress(projectId, undefined, linked),
  };
  if (file === null) {
    return (
      <EmptyState
        compact
        icon="file-search"
        title="No file selected"
        description="Select a file in the tree to see it here."
      />
    );
  }
  return (
    <>
      <h3 className="files-preview-name" title={file.path}>
        {nameOf(file.path)}
      </h3>
      <FileContents projectId={projectId} commit={file.commit} path={file.path} links={links} />
    </>
  );
}
