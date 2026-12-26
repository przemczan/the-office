import { useQuery } from "@tanstack/react-query";
import { Dialog } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { shelfToolQueries } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { fileSizeWords } from "../../shell/repository-files/repository-files-words.ts";

interface FilesOfVersion {
  readonly toolId: string;
  readonly version: number;
}

export const filesTitle = (version: number): string => `Files of version ${version}`;

/** "Files of version N", in a window of its own. */
export function FilesDialog({
  toolId,
  version,
  onClose,
}: FilesOfVersion & { readonly onClose: () => void }): ReactNode {
  return (
    <Dialog size="large" title={filesTitle(version)} onClose={onClose}>
      <VersionFiles toolId={toolId} version={version} />
    </Dialog>
  );
}

/** A version's files beside the one picked, to read only. */
export function VersionFiles({ toolId, version }: FilesOfVersion): ReactNode {
  const { data, error } = useQuery(shelfToolQueries.files(toolId, version));
  const [picked, setPicked] = useState<string>();
  const shown = picked ?? data?.files[0]?.path;
  return (
    <>
      {error && <RefusalAlert title="The files can't be read" error={error} />}
      {data && (
        <div className="tool-files">
          <ul aria-label="Files">
            {data.files.map(({ path, bytes }) => (
              <li key={path}>
                <button type="button" aria-pressed={path === shown} onClick={() => setPicked(path)}>
                  <span>{path}</span>
                  <small>{fileSizeWords(bytes)}</small>
                </button>
              </li>
            ))}
          </ul>
          {shown !== undefined && <FileText toolId={toolId} version={version} path={shown} />}
        </div>
      )}
    </>
  );
}

function FileText({
  toolId,
  version,
  path,
}: FilesOfVersion & { readonly path: string }): ReactNode {
  const { data, error } = useQuery(shelfToolQueries.file(toolId, version, path));
  if (error) return <RefusalAlert title={`${path} can't be shown`} error={error} />;
  return (
    <pre role="region" aria-label={path} tabIndex={0}>
      {data?.text}
    </pre>
  );
}
