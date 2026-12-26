import { useQuery } from "@tanstack/react-query";
import { Dialog } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { shelfToolQueries } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { fileSizeWords } from "../../shell/repository-files/repository-files-words.ts";

/** "Files of version N": its files beside the one picked, to read only. */
export function FilesDialog({
  toolId,
  version,
  onClose,
}: {
  readonly toolId: string;
  readonly version: number;
  readonly onClose: () => void;
}): ReactNode {
  const { data, error } = useQuery(shelfToolQueries.files(toolId, version));
  const [picked, setPicked] = useState<string>();
  const shown = picked ?? data?.files[0]?.path;
  return (
    <Dialog size="large" title={`Files of version ${version}`} onClose={onClose}>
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
    </Dialog>
  );
}

function FileText({
  toolId,
  version,
  path,
}: {
  readonly toolId: string;
  readonly version: number;
  readonly path: string;
}): ReactNode {
  const { data, error } = useQuery(shelfToolQueries.file(toolId, version, path));
  if (error) return <RefusalAlert title={`${path} can't be shown`} error={error} />;
  return (
    <pre role="region" aria-label={path} tabIndex={0}>
      {data?.text}
    </pre>
  );
}
