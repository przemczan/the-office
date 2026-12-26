import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type {
  Experiment,
  ExperimentTryTask,
  ExperimentTryTaskDraft,
  Project,
} from "@the-office/contracts";
import { Alert, Button, Dialog, Icon, Input, Textarea } from "@the-office/ui";
import { useId, useState, type ReactNode } from "react";
import {
  createTaskFromTry,
  experimentQueries,
  useExperimentChange,
} from "../../api/experiments.ts";
import { BlockLoader } from "../../shell/block-loader.tsx";
import { useNotices, type Notice } from "../../shell/toasts.tsx";
import { ExperimentReasons } from "./experiment-reasons.tsx";
import { asSentence } from "./experiment-try-words.ts";
import { experimentReasons } from "./experiment-words.ts";

/**
 * Make a Task from a try, its Title and Description filled in, with what to know of its change
 * first (spec screens/experiments.md, "Make a Task").
 */
export function MakeTaskWindow({
  experiment,
  number,
  project,
  onClose,
}: {
  readonly experiment: Experiment;
  readonly number: number;
  readonly project: Project | undefined;
  readonly onClose: () => void;
}): ReactNode {
  const formId = useId();
  const notices = useNotices();
  const making = useExperimentChange(createTaskFromTry);
  const { data: draft, error } = useQuery(experimentQueries.tryTaskDraft(experiment.id, number));
  const make = (words: TaskWords): void =>
    making.mutate(
      { experimentId: experiment.id, number, ...words },
      {
        onSuccess: (task) => {
          notices.show(taskMadeNotice(task));
          onClose();
        },
      },
    );
  return (
    <Dialog
      size="medium"
      title={`Make a Task from try ${number}`}
      onClose={onClose}
      actions={
        <Button
          type="submit"
          form={formId}
          variant="primary"
          iconLeft={<Icon name="plus" size={14} />}
          loading={making.isPending}
          disabled={!draft}
        >
          Make the Task
        </Button>
      }
    >
      <div className="dialog-stack">
        {making.error && (
          <ExperimentReasons
            title="The Task wasn't made"
            reasons={experimentReasons(making.error)}
          />
        )}
        {draft && (
          <TaskForm
            id={formId}
            draft={draft}
            projectName={project?.name ?? "the Experiment's Project"}
            onMake={make}
          />
        )}
        {!draft && error && (
          <ExperimentReasons title="No Task can be made" reasons={experimentReasons(error)} />
        )}
        {!draft && !error && <BlockLoader shape="text" label="Reading the change…" />}
      </div>
    </Dialog>
  );
}

function taskMadeNotice({ id, title }: ExperimentTryTask): Notice {
  return {
    key: `task-from-try-${id}`,
    title: "Task made in Backlog, with the change on its branch.",
    description: (
      <Link to="/tasks/$taskId" params={{ taskId: id }}>
        {title}
      </Link>
    ),
  };
}

interface TaskWords {
  readonly title: string;
  readonly description: string;
}

function TaskForm({
  id,
  draft,
  projectName,
  onMake,
}: {
  readonly id: string;
  readonly draft: ExperimentTryTaskDraft;
  readonly projectName: string;
  readonly onMake: (words: TaskWords) => void;
}): ReactNode {
  const [title, setTitle] = useState(draft.title);
  const [description, setDescription] = useState(draft.description);
  return (
    <form
      id={id}
      className="dialog-stack"
      onSubmit={(event) => {
        event.preventDefault();
        onMake({ title, description });
      }}
    >
      <ChangeAlerts draft={draft} />
      <Input
        label="Title"
        required
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      <Textarea
        label="Description"
        rows={12}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
      />
      <p className="experiment-hint">
        It goes to Backlog of {projectName}, to be planned, reviewed and published as any Task. Its
        branch starts with the change{keptBeforeWords(draft.keptBefore)}.
      </p>
    </form>
  );
}

function ChangeAlerts({
  draft: { baseBranch, newCommits, conflictedFiles, whyUndone },
}: {
  readonly draft: ExperimentTryTaskDraft;
}): ReactNode {
  const files = conflictedFiles.length;
  return (
    <>
      {files > 0 && (
        <Alert
          tone="warning"
          title={`The change no longer fits: ${files === 1 ? "1 file conflicts" : `${files} files conflict`}`}
        >
          <ul className="experiment-conflicts" aria-label="Files that conflict">
            {conflictedFiles.map((file) => (
              <li key={file}>
                <code>{file}</code>
              </li>
            ))}
          </ul>
          Changed on {baseBranch} since. The Task can still be made: its first Agent Stage resolves
          them.
        </Alert>
      )}
      {files === 0 && newCommits > 0 && (
        <Alert
          tone="info"
          title={
            newCommits === 1
              ? `${baseBranch} has 1 new commit since`
              : `${baseBranch} has ${newCommits.toLocaleString("en-US")} new commits since`
          }
        >
          The change still fits. Its score was measured without {newCommits === 1 ? "it" : "them"}.
        </Alert>
      )}
      {whyUndone !== null && (
        <Alert tone="warning" title="This try was undone">
          {whyUndone !== "" && `${asSentence(whyUndone)} `}The Task holds the change all the same.
        </Alert>
      )}
    </>
  );
}

function keptBeforeWords(kept: number): string {
  if (kept === 0) return "";
  return kept === 1 ? ", the one kept before it included" : `, the ${kept} kept before it included`;
}
