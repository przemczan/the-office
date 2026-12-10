import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { FilesSpace, FilesSpaceEntry, FilesSpaceVersion } from "@the-office/contracts";
import { Button, Card, Dialog, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { binItemContentUrl, filesSpaceQueries } from "../../../api/files.ts";
import { useFilesSpaceProgress } from "../../../shell/files-spaces/files-space-progress-context.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import { restoreEach, writeRefusalOf } from "../bin/restore-from-bin.ts";
import {
  cantRestoreTitle,
  DOWNLOAD,
  downloadVersionLabel,
  entryKindShown,
  noVersionWords,
  OPEN,
  openVersionLabel,
  RESTORE,
  RESTORE_THIS_VERSION,
  RESTORE_VERSION_TITLE,
  restoreVersionWords,
  versionLine,
  versionReplaced,
  VERSIONS,
  versionRestoredToast,
  versionsHead,
  writesDisabledWords,
} from "../files-spaces-words.ts";
import { useFilesSpaceSettings } from "../open-files-space.tsx";
import { FileWindow, windowKindOf } from "./file-windows.tsx";

/**
 * A file's earlier versions, newest first, each with Open, which opens it as the file opens by its
 * kind (a Download for a kind that only downloads), and Restore this version, which asks once in a
 * small window (spec screens/files-spaces.md, "Versions"). A file changed since the page read it
 * refuses the restore, and the page reads it again.
 */
export function VersionsCard({
  filesSpace,
  entry,
  versions,
  onReadAgain,
}: {
  readonly filesSpace: FilesSpace;
  readonly entry: FilesSpaceEntry;
  readonly versions: readonly FilesSpaceVersion[];
  readonly onReadAgain: () => void;
}): ReactNode {
  const { binPeriodDays } = useFilesSpaceSettings();
  const [restoring, setRestoring] = useState<FilesSpaceVersion>();
  const [opened, setOpened] = useState<FilesSpaceVersion>();
  const disabledWhy = writesDisabledWords(filesSpace);
  const windowKind = windowKindOf(entryKindShown(entry));
  return (
    <section aria-label={VERSIONS} className="files-file-card">
      <Card title={versionsHead(versions.length)} padding="none">
        {versions.length === 0 ? (
          <p className="files-file-card-empty">{noVersionWords(binPeriodDays)}</p>
        ) : (
          <ul className="files-file-rows">
            {versions.map((version) => (
              <li key={version.binItemId} className="files-version">
                <div className="files-version-text">
                  <strong>{versionReplaced(version.replacedAt, version.by)}</strong>
                  <span>{versionLine(version.size, version.deleteForGoodAt)}</span>
                </div>
                {windowKind === undefined ? (
                  <a
                    className="link-button"
                    href={binItemContentUrl(filesSpace.id, version.binItemId)}
                    download={entry.name}
                    aria-label={downloadVersionLabel(version.replacedAt)}
                  >
                    <Icon name="download" size={14} />
                    {DOWNLOAD}
                  </a>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    iconLeft={<Icon name="external-link" size={14} />}
                    aria-label={openVersionLabel(version.replacedAt)}
                    onClick={() => setOpened(version)}
                  >
                    {OPEN}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  iconLeft={<Icon name="rotate-ccw" size={14} />}
                  disabled={disabledWhy !== undefined}
                  title={disabledWhy}
                  onClick={() => setRestoring(version)}
                >
                  {RESTORE_THIS_VERSION}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {opened && windowKind !== undefined && (
        <FileWindow
          kind={windowKind}
          entry={entry}
          version={opened}
          onClose={() => setOpened(undefined)}
        />
      )}
      {restoring && (
        <RestoreVersionWindow
          filesSpace={filesSpace}
          entry={entry}
          version={restoring}
          onReadAgain={onReadAgain}
          onClose={() => setRestoring(undefined)}
        />
      )}
    </section>
  );
}

function RestoreVersionWindow({
  filesSpace,
  entry,
  version,
  onReadAgain,
  onClose,
}: {
  readonly filesSpace: FilesSpace;
  readonly entry: FilesSpaceEntry;
  readonly version: FilesSpaceVersion;
  readonly onReadAgain: () => void;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const { askClash } = useFilesSpaceProgress();
  const restoring = useMutation({
    mutationFn: async () => {
      const restored = await restoreEach(
        filesSpace,
        [
          {
            binItemId: version.binItemId,
            onClash: "replace",
            ...(entry.changeTag !== null && { changeTag: entry.changeTag }),
          },
        ],
        askClash,
      );
      if (restored.failed !== undefined) throw restored.failed;
      return restored;
    },
    onSuccess: async ({ cancelled }) => {
      onClose();
      if (cancelled) return;
      showToast(versionRestoredToast(entry.name));
      await queryClient.invalidateQueries({
        queryKey: filesSpaceQueries.entry(filesSpace.id, entry.id).queryKey,
      });
    },
    onError: (error) => {
      const refusal = writeRefusalOf(error);
      if (refusal?.kind !== "changed-since-read") return;
      onClose();
      showToast(refusal.message);
      onReadAgain();
    },
  });
  return (
    <Dialog
      size="small"
      title={RESTORE_VERSION_TITLE}
      onClose={onClose}
      actions={
        <Button variant="primary" loading={restoring.isPending} onClick={() => restoring.mutate()}>
          {RESTORE}
        </Button>
      }
    >
      <div className="dialog-stack">
        {restoring.error && writeRefusalOf(restoring.error)?.kind !== "changed-since-read" && (
          <RefusalAlert title={cantRestoreTitle(entry.name)} error={restoring.error} />
        )}
        <p className="dialog-text">{restoreVersionWords(version.replacedAt)}</p>
      </div>
    </Dialog>
  );
}
