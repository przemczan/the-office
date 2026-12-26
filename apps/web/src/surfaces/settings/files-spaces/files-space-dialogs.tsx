import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { FilesSpace, FilesSpaceStorageChangeFiles } from "@the-office/contracts";
import { Button, Dialog, RadioList } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { filesSpaceQueries, removeFilesSpace } from "../../../api/files.ts";
import { shelfToolsFolderQueries } from "../../../api/shelf-tools-folder.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import {
  changeStorageTitleOf,
  CHECKING_THE_STORAGE,
  copyTheFilesThereWords,
  removeTitleOf,
  removeWords,
  toolsKeepFilesWords,
  USE_WHAT_IS_THERE_WORDS,
} from "./files-space-words.ts";

/**
 * "Change <Files space>'s storage" (spec §2.17, "Changing a Files space's storage"): what happens
 * to the files as its place or root folder changes, asked before the change is sent, as the
 * service refuses one without it. A failed check closes it and shows on the Storage card.
 */
export function ChangeStorageDialog({
  filesSpace,
  changing,
  change,
  onClose,
}: {
  readonly filesSpace: FilesSpace;
  readonly changing: boolean;
  readonly change: (files: FilesSpaceStorageChangeFiles) => void;
  readonly onClose: () => void;
}): ReactNode {
  const [files, setFiles] = useState<FilesSpaceStorageChangeFiles>("copy");
  return (
    <Dialog
      size="small"
      title={changeStorageTitleOf(filesSpace.name)}
      onClose={onClose}
      unsavedChanges={false}
      actions={
        <Button loading={changing} onClick={() => change(files)}>
          Change the storage
        </Button>
      }
    >
      <div className="dialog-stack">
        <RadioList
          label="What happens to the files"
          name={`files-space-change-${filesSpace.id}`}
          value={files}
          disabled={changing}
          onChange={(value) => setFiles(value === "use-what-is-there" ? value : "copy")}
          options={[
            {
              value: "copy",
              label: "Copy the files there",
              detail: <p className="dialog-text">{copyTheFilesThereWords(filesSpace.name)}</p>,
            },
            {
              value: "use-what-is-there",
              label: "Use what is there",
              detail: <p className="dialog-text">{USE_WHAT_IS_THERE_WORDS}</p>,
            },
          ]}
        />
        {changing && (
          <p className="card-note" role="status">
            {CHECKING_THE_STORAGE}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/** "Remove <Files space>?" (spec §2.17, "Removing a Files space"): its files stay in the storage. */
export function RemoveFilesSpaceDialog({
  filesSpace,
  onClose,
}: {
  readonly filesSpace: FilesSpace;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const navigate = useNavigate();
  const marks = useQuery(shelfToolsFolderQueries.marks());
  const toolsKeepFiles = toolsKeepFilesWords(
    marks.data?.tools.filter(({ filesSpaceId }) => filesSpaceId === filesSpace.id).length ?? 0,
  );
  const removing = useMutation({
    mutationFn: () => removeFilesSpace(filesSpace.id),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: filesSpaceQueries.one(filesSpace.id).queryKey });
      await queryClient.invalidateQueries({ queryKey: filesSpaceQueries.list().queryKey });
      showToast(`${filesSpace.name} was removed. Its files stay in the storage.`);
      onClose();
      await navigate({ to: "/settings/files-spaces" });
    },
  });
  return (
    <Dialog
      size="small"
      title={removeTitleOf(filesSpace.name)}
      onClose={onClose}
      actions={
        <Button
          variant="danger"
          // Held until it is known how many tools keep files there, as the window says so.
          loading={removing.isPending || marks.isPending}
          onClick={() => removing.mutate()}
        >
          Remove
        </Button>
      }
    >
      <div className="dialog-stack">
        {removing.error && (
          <RefusalAlert title={`${filesSpace.name} can't be removed`} error={removing.error} />
        )}
        <p className="dialog-text">{removeWords(filesSpace)}</p>
        {toolsKeepFiles !== undefined && <p className="dialog-text">{toolsKeepFiles}</p>}
      </div>
    </Dialog>
  );
}
