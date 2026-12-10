import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
  addFilesSpaceCopies,
  addFilesSpaceLinks,
  attachmentQueries,
  type FilesSpaceAttachmentOwner,
} from "../../api/work.ts";
import {
  addressesOf,
  FilesSpacePicker,
} from "../../shell/files-space-picker/files-space-picker.tsx";

/**
 * Add › From a Files space on a Task's, an Initiative's or an Idea's Attachments: the Files space
 * picker in a window of its own, "For this work" being the Projects' Project spaces, attaching what
 * is picked as Files space links or copies.
 */
export function AttachFromFilesSpace({
  owner,
  projectIds,
  onClose,
}: {
  readonly owner: FilesSpaceAttachmentOwner;
  readonly projectIds: readonly string[];
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  return (
    <FilesSpacePicker
      use={{
        kind: "attach",
        work: { projectIds },
        onAttach: async (picked, as) => {
          const add = as === "links" ? addFilesSpaceLinks : addFilesSpaceCopies;
          const added = await add(owner, addressesOf(picked));
          void queryClient.invalidateQueries(attachmentQueries.of(owner));
          // The service leaves out a link the work has already.
          return added.length;
        },
      }}
      onClose={onClose}
    />
  );
}
