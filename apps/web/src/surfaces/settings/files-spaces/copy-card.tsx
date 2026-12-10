import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FILES_SPACE_COPIED_WORDS, type FilesSpace } from "@the-office/contracts";
import { Alert, Button, Card, Icon, ProgressBar } from "@the-office/ui";
import type { ReactNode } from "react";
import { cancelFilesSpaceCopy, filesSpaceQueries } from "../../../api/files.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import {
  BEING_COPIED,
  COPY_PROGRESS,
  copiedOfWords,
  copyNotFinishedWords,
} from "./files-space-words.ts";

/**
 * Above the Storage card (spec §2.17, "The copy"): a copy to a new storage while it runs, with its
 * meter and Cancel; once it ended, how. Null when no copy ran.
 */
export function CopyCard({ filesSpace }: { readonly filesSpace: FilesSpace }): ReactNode {
  const { copy, lastCopy } = filesSpace;
  const queryClient = useQueryClient();
  const cancelling = useMutation({
    mutationFn: () => cancelFilesSpaceCopy(filesSpace.id),
    onSuccess: async (answered) => {
      queryClient.setQueryData(filesSpaceQueries.one(filesSpace.id).queryKey, answered);
      await queryClient.invalidateQueries({ queryKey: filesSpaceQueries.list().queryKey });
    },
  });
  if (copy !== null) {
    return (
      <Card>
        <section className="files-space-copy" aria-label={BEING_COPIED} role="status">
          <div className="files-space-copy-top">
            <Icon name="refresh-cw" size={16} />
            <strong>{BEING_COPIED}</strong>
            <Button
              variant="secondary"
              size="sm"
              loading={cancelling.isPending}
              onClick={() => cancelling.mutate()}
            >
              Cancel
            </Button>
          </div>
          <ProgressBar
            value={copy.files.done}
            max={Math.max(copy.files.total, 1)}
            tone="info"
            size="sm"
            label={COPY_PROGRESS}
          />
          <p className="settings-note">{copiedOfWords(copy)}</p>
          {cancelling.error && (
            <RefusalAlert title="The copy wasn't cancelled" error={cancelling.error} />
          )}
        </section>
      </Card>
    );
  }
  if (lastCopy === null) return null;
  return lastCopy.end === "copied" ? (
    <Alert tone="success" title={FILES_SPACE_COPIED_WORDS} />
  ) : (
    <Alert tone="warning" title={copyNotFinishedWords(filesSpace.name)}>
      {lastCopy.words}
    </Alert>
  );
}
