import { useQuery } from "@tanstack/react-query";
import type { Attachment, AttachmentOwner, Initiative } from "@the-office/contracts";
import { Button } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { pipelineQueries } from "../../api/pipelines.ts";
import { attachmentQueries } from "../../api/work.ts";
import { BlockLoaderOrProblem } from "../../shell/block-loader.tsx";
import { AddAttachmentDialog } from "./add-attachment-dialog.tsx";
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

/** A Task's Attachments in their tab, by round, with Select and Add. */
export function AttachmentsBlock({
  owner,
  ownerTitle,
}: {
  readonly owner: AttachmentOwner;
  readonly ownerTitle: string;
}): ReactNode {
  const attachments = useQuery(attachmentQueries.of(owner));
  const [adding, setAdding] = useState(false);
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
            <AddButton onClick={() => setAdding(true)} />
          </>
        )
      }
    >
      <AttachmentsBody
        owner={owner}
        ownerTitle={ownerTitle}
        adding={adding}
        onAdded={() => setAdding(false)}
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
  const owner: AttachmentOwner = { kind: "initiative", initiativeId: initiative.id };
  const fold = useFold({ kind: "initiative", id: initiative.id }, "attachments", true);
  const attachments = useQuery(attachmentQueries.of(owner));
  const [adding, setAdding] = useState(false);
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
              onClick={() => {
                fold.open();
                setAdding(true);
              }}
            />
          </>
        )
      }
    >
      <AttachmentsBody
        owner={owner}
        ownerTitle={initiative.name}
        adding={adding}
        onAdded={() => setAdding(false)}
        selection={selection}
        onSelection={setSelection}
      />
    </RecordFold>
  );
}

function AddButton({ onClick }: { readonly onClick: () => void }): ReactNode {
  return (
    <Button size="sm" variant="secondary" onClick={onClick}>
      Add
    </Button>
  );
}

function AttachmentsBody({
  owner,
  ownerTitle,
  adding,
  onAdded,
  selection,
  onSelection,
}: {
  readonly owner: AttachmentOwner;
  readonly ownerTitle: string;
  readonly adding: boolean;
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
      {adding && <AddAttachmentDialog owner={owner} ownerTitle={ownerTitle} onClose={onAdded} />}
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
