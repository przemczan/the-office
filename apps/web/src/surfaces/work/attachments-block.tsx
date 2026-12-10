import { useQuery } from "@tanstack/react-query";
import type { Attachment, AttachmentOwner, Initiative } from "@the-office/contracts";
import { useState, type ReactNode } from "react";
import { pipelineQueries } from "../../api/pipelines.ts";
import { attachmentQueries, type FilesSpaceAttachmentOwner } from "../../api/work.ts";
import { AddAttachmentMenu } from "../../shell/attachments/add-attachment-menu.tsx";
import { BlockLoaderOrProblem } from "../../shell/block-loader.tsx";
import { AddAttachmentDialog } from "./add-attachment-dialog.tsx";
import { AttachFromFilesSpace } from "./attach-from-files-space.tsx";
import {
  attachmentRounds,
  oneRound,
  type AttachmentRound,
} from "../../shell/attachments/attachment-rounds.ts";
import {
  NOTHING_PICKED,
  type AttachmentSelection,
} from "../../shell/attachments/attachment-selection.ts";
import { attachmentsSummary } from "./initiative-words.ts";
import { RecordBlock } from "./record-block.tsx";
import { RecordFold } from "./record-fold.tsx";
import { useFold } from "./record-folds.ts";
import { SelectableAttachments, SelectButton } from "./select-attachments.tsx";

/** What Add opens: the Attach window to upload, or the Files space picker. */
type Adding = "upload" | "files-space";

/** A Task's Attachments in their tab, by round, with Select and Add. */
export function AttachmentsBlock({
  owner,
  ownerTitle,
  projectIds,
}: {
  readonly owner: FilesSpaceAttachmentOwner;
  readonly ownerTitle: string;
  /** Its Projects, whose Project spaces the Files space picker offers first. */
  readonly projectIds: readonly string[];
}): ReactNode {
  const attachments = useQuery(attachmentQueries.of(owner));
  const [adding, setAdding] = useState<Adding>();
  const [selection, setSelection] = useState<AttachmentSelection>();
  return (
    <RecordBlock
      icon="paperclip"
      title="Attachments"
      // The selection's bar takes their place.
      actions={
        !selection && (
          <>
            <SelectButton
              attachments={attachments.data}
              onSelect={() => setSelection(NOTHING_PICKED)}
            />
            <AddButton onAdd={setAdding} />
          </>
        )
      }
    >
      <AttachmentsBody
        owner={owner}
        ownerTitle={ownerTitle}
        projectIds={projectIds}
        adding={adding}
        onAdded={() => setAdding(undefined)}
        selection={selection}
        onSelection={setSelection}
      />
    </RecordBlock>
  );
}

/** An Initiative's Attachments, a fold of its record, with Select and Add. */
export function InitiativeAttachments({
  initiative,
}: {
  readonly initiative: Initiative;
}): ReactNode {
  const owner: FilesSpaceAttachmentOwner = { kind: "initiative", initiativeId: initiative.id };
  const fold = useFold({ kind: "initiative", id: initiative.id }, "attachments", true);
  const attachments = useQuery(attachmentQueries.of(owner));
  const [adding, setAdding] = useState<Adding>();
  const [selection, setSelection] = useState<AttachmentSelection>();
  return (
    <RecordFold
      fold={fold}
      icon="paperclip"
      title="Attachments"
      summary={attachmentsSummary(attachments.data?.length ?? 0)}
      side={
        !selection && (
          <>
            <SelectButton
              attachments={attachments.data}
              onSelect={() => {
                fold.open();
                setSelection(NOTHING_PICKED);
              }}
            />
            <AddButton
              onAdd={(chosen) => {
                fold.open();
                setAdding(chosen);
              }}
            />
          </>
        )
      }
    >
      <AttachmentsBody
        owner={owner}
        ownerTitle={initiative.name}
        projectIds={initiative.projectIds}
        adding={adding}
        onAdded={() => setAdding(undefined)}
        selection={selection}
        onSelection={setSelection}
      />
    </RecordFold>
  );
}

function AddButton({ onAdd }: { readonly onAdd: (adding: Adding) => void }): ReactNode {
  return (
    <AddAttachmentMenu
      onUpload={() => onAdd("upload")}
      onFromFilesSpace={() => onAdd("files-space")}
    />
  );
}

function AttachmentsBody({
  owner,
  ownerTitle,
  projectIds,
  adding,
  onAdded,
  selection,
  onSelection,
}: {
  readonly owner: FilesSpaceAttachmentOwner;
  readonly ownerTitle: string;
  readonly projectIds: readonly string[];
  readonly adding: Adding | undefined;
  readonly onAdded: () => void;
  readonly selection: AttachmentSelection | undefined;
  readonly onSelection: (selection: AttachmentSelection | undefined) => void;
}): ReactNode {
  const attachments = useQuery(attachmentQueries.of(owner));
  const rounds = useRoundsOf(owner, attachments.data ?? []);
  return (
    <>
      {attachments.data?.length === 0 ? (
        <p className="task-quiet">None</p>
      ) : attachments.data && rounds ? (
        <SelectableAttachments
          owner={owner}
          rounds={rounds}
          selection={selection}
          onSelection={onSelection}
        />
      ) : (
        <BlockLoaderOrProblem
          reads={[attachments]}
          shape="rows"
          count={3}
          label="Loading the Attachments…"
        />
      )}
      {adding === "upload" && (
        <AddAttachmentDialog owner={owner} ownerTitle={ownerTitle} onClose={onAdded} />
      )}
      {adding === "files-space" && (
        <AttachFromFilesSpace owner={owner} projectIds={projectIds} onClose={onAdded} />
      )}
    </>
  );
}

/** A Task's Attachments by the rounds its Gates' send-backs made; anything else's in one. */
function useRoundsOf(
  owner: AttachmentOwner,
  attachments: readonly Attachment[],
): AttachmentRound[] | undefined {
  const taskId = owner.kind === "task" ? owner.taskId : "";
  const taskStages = useQuery({ ...pipelineQueries.taskStages(taskId), enabled: taskId !== "" });
  // Without the Stages, as when they fail to load, the rounds aren't known: all in one.
  if (owner.kind !== "task" || taskStages.isError) return oneRound(attachments);
  // Until the Stages come: none rather than one round that then splits.
  return taskStages.data && attachmentRounds(attachments, taskStages.data.stages ?? []);
}
