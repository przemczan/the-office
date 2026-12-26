import { useQuery } from "@tanstack/react-query";
import { Link, useMatch, useNavigate } from "@tanstack/react-router";
import type { Role, Task, TaskChanges, TaskStages } from "@the-office/contracts";
import {
  Badge,
  Button,
  Dialog,
  usePhone,
  type DialogMoreAction,
  type DialogStep,
} from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { dropAtGate } from "../../api/pipelines.ts";
import { projectQueries } from "../../api/projects.ts";
import { attachmentQueries } from "../../api/work.ts";
import { AttachmentGallery } from "../attachments/attachment-gallery.tsx";
import { oneRound } from "../attachments/attachment-rounds.ts";
import {
  DropReasonField,
  dropReasonOf,
  NO_DROP_REASON,
  type DropReasonDraft,
} from "./drop-reason-field.tsx";
import { DropButton, useDroppingTask, WhatDroppingDoes } from "./drop-task-dialog.tsx";
import {
  ContinueNotesField,
  ContinueRefused,
  SendBackFields,
  useContinuingAtGate,
  useContinuingWithNotes,
  useSendingBack,
  type ContinuingWithNotes,
  type SendingBack,
} from "./gate-actions.tsx";
import {
  attachmentsOfThisRound,
  continueAtGateLabel,
  definitionOfDoneFact,
  gateHeading,
  gateQuestion,
  linesChanged,
  statementsAtTheCheck,
  testsBeforeGate,
  testsFact,
} from "./gate-card-words.ts";
import { GateStatements } from "./gate-statements.tsx";
import { CONTINUE_WITH_NOTES, SEND_BACK_WITH_NOTES, type WaitingGate } from "./gate-words.ts";
import { RECORD_ELEMENT_ID } from "./record-tab.ts";

export type GateStep = "continue-with-notes" | "send-back" | "drop";

/**
 * The Gate's details (spec 4.1): what the work came to in four facts and the Attachments of this
 * round, with every action in the bar. Continue's and Send back's notes and Drop's confirmation are
 * steps over the bar, as no window opens on another.
 */
export function GateWindow({
  task,
  taskStages,
  waiting,
  roles,
  openedAt,
  onClose,
}: {
  readonly task: Task;
  readonly taskStages: TaskStages;
  readonly waiting: WaitingGate;
  readonly roles: readonly Role[] | undefined;
  /** The step it opens at, for an action pressed on the card; its facts alone otherwise. */
  readonly openedAt?: GateStep | undefined;
  readonly onClose: () => void;
}): ReactNode {
  const [step, setStep] = useState(openedAt);
  const continuing = useContinuingAtGate(task, waiting);
  const continuingWithNotes = useContinuingWithNotes(task, waiting, roles, onClose);
  const sending = useSendingBack(task, waiting.sendBackTargets, roles, onClose);
  const [dropReason, setDropReason] = useState<DropReasonDraft>(NO_DROP_REASON);
  const sentReason = dropReasonOf(dropReason);
  const dropping = useDroppingTask(
    () => dropAtGate(task.id, "reason" in sentReason ? sentReason.reason : undefined),
    onClose,
  );
  const allAttachments = useQuery(attachmentQueries.of({ kind: "task", taskId: task.id })).data;
  const attachments = attachmentsOfThisRound(
    allAttachments ?? [],
    taskStages.stages ?? [],
    waiting,
  );
  const busy = continuing.isPending;
  const statements = statementsAtTheCheck(task, taskStages, waiting);
  const continueWords = continueAtGateLabel(waiting, statements);
  const cancelStep = (): void => setStep(undefined);
  const phone = usePhone();
  const openChanges = useOpeningChanges(task.id, onClose);
  const steps: Record<GateStep, DialogStep> = {
    "continue-with-notes": continueWithNotesStep(continuingWithNotes, continueWords, cancelStep),
    "send-back": sendBackStep(sending, cancelStep),
    drop: {
      content: (
        <>
          <p className="dialog-text">
            <strong>Drop {task.title}?</strong>
          </p>
          <WhatDroppingDoes error={dropping.error} />
          <DropReasonField task={task} draft={dropReason} onChange={setDropReason} />
        </>
      ),
      actions: <DropButton label="Drop" sent={sentReason} dropping={dropping} />,
      onCancel: () => {
        setDropReason(NO_DROP_REASON);
        cancelStep();
      },
    },
  };
  const continueButton = (
    <Button
      variant="accent"
      loading={continuing.isPending}
      disabled={busy}
      onClick={() => continuing.mutate(undefined, { onSuccess: onClose })}
    >
      {continueWords}
    </Button>
  );
  // A Routine's wait is only let through, sent back or dropped (spec task-page.md, "Gate").
  const takesNotes = waiting.nextAgentStage !== undefined && !waiting.readyToPublish;
  // On a phone the bar holds Continue, More and Close: the rest are the More sheet's rows.
  const moreActions: DialogMoreAction[] = [
    { label: "Open Changes", onSelect: openChanges },
    ...(takesNotes
      ? [
          {
            label: CONTINUE_WITH_NOTES,
            disabled: busy,
            onSelect: () => setStep("continue-with-notes"),
          },
        ]
      : []),
    ...(waiting.sendBackTargets.length > 0
      ? [{ label: SEND_BACK_WITH_NOTES, disabled: busy, onSelect: () => setStep("send-back") }]
      : []),
    { label: "Drop", danger: true, disabled: busy, onSelect: () => setStep("drop") },
  ];
  return (
    <Dialog
      size="large"
      title={
        <span className="gate-window-title">
          <Badge tone="accent">Gate</Badge>
          {gateHeading(waiting)}
        </span>
      }
      onClose={onClose}
      step={step && steps[step]}
      {...(phone
        ? { actions: continueButton, moreActions }
        : {
            actions: (
              <>
                {continueButton}
                <OpenChanges taskId={task.id} onOpen={onClose} />
                {takesNotes && (
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => setStep("continue-with-notes")}
                  >
                    {CONTINUE_WITH_NOTES}
                  </Button>
                )}
                {waiting.sendBackTargets.length > 0 && (
                  <Button variant="secondary" disabled={busy} onClick={() => setStep("send-back")}>
                    {SEND_BACK_WITH_NOTES}
                  </Button>
                )}
                <Button variant="danger" disabled={busy} onClick={() => setStep("drop")}>
                  Drop
                </Button>
              </>
            ),
          })}
    >
      <div className="gate-window">
        {continuing.error && <ContinueRefused error={continuing.error} />}
        <div className="gate-question">{gateQuestion(waiting)}</div>
        <GateFacts task={task} taskStages={taskStages} waiting={waiting} />
        <GateStatements {...statements} />
        {attachments.length > 0 && (
          <section aria-label="Attachments">
            <AttachmentGallery rounds={oneRound(attachments)} />
          </section>
        )}
      </div>
    </Dialog>
  );
}

function continueWithNotesStep(
  continuing: ContinuingWithNotes,
  continueWords: string,
  onCancel: () => void,
): DialogStep {
  return {
    content: <ContinueNotesField continuing={continuing} />,
    actions: (
      <Button
        variant="accent"
        loading={continuing.isPending}
        disabled={!continuing.written}
        title={continuing.written ? undefined : "Write your notes first"}
        onClick={continuing.send}
      >
        {continueWords}
      </Button>
    ),
    onCancel,
  };
}

function sendBackStep(sending: SendingBack, onCancel: () => void): DialogStep {
  return {
    content: <SendBackFields sending={sending} />,
    actions: (
      <Button
        loading={sending.isPending}
        disabled={!sending.written}
        title={sending.written ? undefined : "Write your feedback first"}
        onClick={sending.send}
      >
        Send back
      </Button>
    ),
    onCancel,
  };
}

function GateFacts({
  task,
  taskStages,
  waiting,
}: {
  readonly task: Task;
  readonly taskStages: TaskStages;
  readonly waiting: WaitingGate;
}): ReactNode {
  const changes = useQuery(projectQueries.taskChanges(task.projectId, task.id)).data;
  const checks = testsBeforeGate(taskStages.testResults, taskStages.stages ?? [], waiting);
  return (
    <dl className="gate-facts">
      <GateFact label="Files changed">{changes?.files.length ?? "–"}</GateFact>
      <GateFact label="Lines">{changes ? <LinesFact changes={changes} /> : "–"}</GateFact>
      <GateFact label="Tests" failed={checks.some(({ state }) => state === "failed")}>
        {testsFact(checks)}
      </GateFact>
      <GateFact label="Definition of Done">{definitionOfDoneFact(task, taskStages)}</GateFact>
    </dl>
  );
}

function GateFact({
  label,
  failed = false,
  children,
}: {
  readonly label: string;
  readonly failed?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div className={`gate-fact${failed ? " gate-fact-failed" : ""}`}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function LinesFact({ changes }: { readonly changes: TaskChanges }): ReactNode {
  const { added, removed } = linesChanged(changes.files);
  return (
    <>
      <span className="changes-added">+{added}</span>{" "}
      <span className="changes-removed">−{removed}</span>
    </>
  );
}

/**
 * Opens the Task's Changes tab, wherever the window opened; leaving the panel out of the address
 * closes it. On the Task's own page the tab is brought into view: the card may have pushed it
 * below the fold.
 */
function useOpeningChanges(taskId: string, onOpen: () => void): () => void {
  const navigate = useNavigate();
  const onItsPage =
    useMatch({ from: "/tasks/$taskId", shouldThrow: false })?.params.taskId === taskId;
  return () => {
    onOpen();
    void navigate({
      to: "/tasks/$taskId",
      params: { taskId },
      search: (shown) =>
        onItsPage
          ? { ...shown, recordTab: "changes", needsYou: undefined }
          : { recordTab: "changes" },
    });
    if (onItsPage) document.getElementById(RECORD_ELEMENT_ID)?.scrollIntoView({ block: "start" });
  };
}

/** The wide bar's link to the Task's Changes tab. */
function OpenChanges({
  taskId,
  onOpen,
}: {
  readonly taskId: string;
  readonly onOpen: () => void;
}): ReactNode {
  const onItsPage =
    useMatch({ from: "/tasks/$taskId", shouldThrow: false })?.params.taskId === taskId;
  return (
    <Link
      className="link-button"
      to="/tasks/$taskId"
      params={{ taskId }}
      search={(shown) =>
        onItsPage
          ? { ...shown, recordTab: "changes", needsYou: undefined }
          : { recordTab: "changes" }
      }
      onClick={() => {
        onOpen();
        if (onItsPage) {
          document.getElementById(RECORD_ELEMENT_ID)?.scrollIntoView({ block: "start" });
        }
      }}
    >
      Open Changes
    </Link>
  );
}
