import { taskBranchOf } from "./branch-deletion.js";
import type { PublishBranchChoices, Task } from "./task.js";
import { TASK_STATE_NAMES } from "./task-states.js";
import { TITLE_LENGTH } from "./title.js";
import type { TaskChange } from "./task-changes.js";
import type { TaskCreated } from "./task-events.js";
import { createTaskMadeFor, type MadeTaskSetting } from "./task-made-for.js";

/** The built-in "Publish a branch" Pipeline, keyed as Pipelines' library keys it. */
export const PUBLISH_A_BRANCH_PIPELINE = "publish-a-branch";

/** What Publish a branch is asked to do, as Work keeps it on the Task (spec 2.1.3). */
export interface BranchPublication {
  readonly projectId: string;
  readonly sourceBranch: string;
  readonly targetBranch: string;
  readonly choices: PublishBranchChoices;
  /** The Pipeline for publishing a branch the Task follows, by id. */
  readonly pipelineId: string;
  /** The Stages left unticked, by name, for its Plan; in the Pipeline's order. */
  readonly skippedStageNames: readonly string[];
  /** The one commit's message, for Squash into one commit; undefined to keep the commits. */
  readonly commitMessage: string | undefined;
}

/** Why a squash is refused without a commit message. */
export const WRITE_A_COMMIT_MESSAGE = "Write a commit message.";

/** The title, `<source>` and `<target>` cut alike when the whole is longer than a title may be. */
export function branchPublicationTitle(
  sourceBranch: string,
  targetBranch: string,
  action: PublishBranchChoices["action"],
): string {
  const words =
    action === "merge"
      ? (source: string, target: string) => `Merge \`${source}\` into \`${target}\``
      : (source: string, target: string) => `Open pull request: \`${source}\` → \`${target}\``;
  const whole = words(sourceBranch, targetBranch);
  if (whole.length <= TITLE_LENGTH) return whole;
  const room = TITLE_LENGTH - words("", "").length;
  const targetRoom = Math.min(targetBranch.length, Math.floor(room / 2));
  const sourceRoom = room - targetRoom;
  return words(cut(sourceBranch, sourceRoom), cut(targetBranch, targetRoom));
}

function cut(branch: string, room: number): string {
  return branch.length <= room ? branch : `${branch.slice(0, Math.max(0, room - 1))}…`;
}

/** What the user asked for, as The Office words it. */
export function branchPublicationDescription(publication: BranchPublication): string {
  const { sourceBranch, targetBranch, choices } = publication;
  const how = choices.commits === "squash" ? "squashed into one commit" : "keeping its commits";
  return choices.action === "merge"
    ? `Merge the branch ${sourceBranch} into ${targetBranch}, ${how}.`
    : `Open a pull request of the branch ${sourceBranch} into ${targetBranch}, ${how}.`;
}

/** The Plan, recording the choices it was made with and the Stages left unticked. */
export function branchPublicationPlan(publication: BranchPublication): string {
  const { sourceBranch, targetBranch, choices, skippedStageNames } = publication;
  const publish =
    choices.action === "merge"
      ? `Publish merges ${sourceBranch} into ${targetBranch} by The Office's own git code, then pushes ${targetBranch} when it tracks a remote.`
      : `Publish pushes ${sourceBranch} without force and opens a pull request into ${targetBranch}, or links the one already open.`;
  const commits =
    choices.commits === "squash"
      ? "The commits are squashed into one commit, with the Task's commit message."
      : `The commits of ${sourceBranch} are kept unchanged: a target that moved is merged into it with one merge commit, never a rebase.`;
  return [
    `Source branch: ${sourceBranch}. Target branch: ${targetBranch}.`,
    `Chosen: ${choices.action === "merge" ? "Merge" : "Open pull request"}, ${choices.commits === "squash" ? "Squash into one commit" : "Keep the commits"}.`,
    skippedStageNames.length === 0
      ? "Every Stage runs."
      : `Left unticked, so they end Skipped: ${skippedStageNames.join(", ")}.`,
    `The Task works on ${sourceBranch} itself; commits its Stages make stay there.`,
    publish,
    commits,
    "A conflict ends the Publish Stage Conflict, naming the files, and leaves both branches as they were.",
  ].join("\n\n");
}

export function branchPublicationDefinitionOfDone(
  publication: BranchPublication,
): readonly string[] {
  const { sourceBranch, targetBranch, choices } = publication;
  return choices.action === "merge"
    ? [
        `${sourceBranch} is merged into ${targetBranch}${choices.commits === "squash" ? " as one commit" : ", its commits kept"}.`,
        `${targetBranch} is pushed when it tracks a remote.`,
      ]
    : [
        `${sourceBranch} is pushed without force.`,
        `A pull request of ${sourceBranch} into ${targetBranch} is open, recording ${choices.commits === "squash" ? "Squash into one commit" : "Keep the commits"}.`,
      ];
}

/**
 * A Publish a branch Task: a Chore Ready on the Project's Pipeline for publishing a branch, its
 * Plan and Definition of Done written by The Office and confirmed, working on the source branch
 * itself. Never part of an Initiative; its commit message is the squash's.
 */
export function createBranchPublicationTask(
  id: string,
  publication: BranchPublication,
  setting: Omit<MadeTaskSetting, "initiativeId">,
  createdAt: Date,
): TaskChange<TaskCreated> {
  const { sourceBranch, targetBranch, choices } = publication;
  return createTaskMadeFor(
    id,
    publication.projectId,
    {
      madeFor: "publish-branch",
      title: branchPublicationTitle(sourceBranch, targetBranch, choices.action),
      description: branchPublicationDescription(publication),
      pipelineId: publication.pipelineId,
      plan: branchPublicationPlan(publication),
      definitionOfDone: branchPublicationDefinitionOfDone(publication),
      publication: { sourceBranch, targetBranch, choices },
      ...(publication.commitMessage === undefined
        ? {}
        : { commitMessage: publication.commitMessage.trim() }),
    },
    { order: setting.order, createdBy: setting.createdBy },
    createdAt,
  );
}

/** Whether the Task is a Publish a branch Task and neither Done nor Dropped. */
export function isOpenBranchPublication(task: Pick<Task, "madeFor" | "state">): boolean {
  return task.madeFor === "publish-branch" && task.state !== "done" && task.state !== "dropped";
}

/** The Stages a Task runs: its Pipeline's, less the ones left unticked when it was made. */
export function stagesTheTaskRuns<Stage extends { readonly key: string }>(
  task: Pick<Task, "publishBranch">,
  stages: readonly Stage[],
): Stage[] {
  const skipped = task.publishBranch?.skippedStageKeys ?? [];
  return stages.filter(({ key }) => !skipped.includes(key));
}

/** A Task as the source's refusals weigh it, with the branch it works on when it is started. */
export interface TaskOnABranch {
  readonly task: Pick<Task, "id" | "title" | "state" | "madeFor" | "sourceBranch">;
  /** The branch it works on while started; undefined when it holds none The Office knows. */
  readonly workingBranch: string | undefined;
}

/**
 * Why Work refuses `source` as a source branch (spec 5.5, "A Publish a branch Task's source
 * branch"): another open Publish a branch Task publishes it, a Task In progress or Waiting on you
 * works on it, or it is a Ready Task's own `office/<id>` branch. Each in plain words naming the
 * Task; empty when Work has none.
 */
export function sourceRefusalsOfWork(source: string, tasks: readonly TaskOnABranch[]): string[] {
  const refusals: string[] = [];
  for (const { task, workingBranch } of tasks) {
    if (isOpenBranchPublication(task) && task.sourceBranch === source) {
      refusals.push(`${task.title} is already publishing ${source}.`);
    } else if (
      (task.state === "in-progress" || task.state === "waiting-on-you") &&
      workingBranch === source
    ) {
      refusals.push(
        `${task.title} is ${TASK_STATE_NAMES[task.state]} on ${source}: two writers would move one branch.`,
      );
    } else if (task.state === "ready" && taskBranchOf(task) === source) {
      refusals.push(
        `${source} is the branch of the Ready Task ${task.title}, which its own Pipeline is about to work on and publish.`,
      );
    }
  }
  return refusals;
}

/**
 * The open Publish a branch Task publishing the Task's own branch `office/<id>`, among `tasks`;
 * undefined when none is. While it is open, the Task's Resume, Unpark, Restart from… and Start
 * over wait (spec 5.5, "A held Task's branch").
 */
export function publishingTheBranchOf(
  taskId: string,
  tasks: readonly Pick<Task, "title" | "madeFor" | "state" | "sourceBranch">[],
): { readonly title: string } | undefined {
  const branch = `office/${taskId}`;
  const publishing = tasks.find(
    (task) => isOpenBranchPublication(task) && task.sourceBranch === branch,
  );
  return publishing && { title: publishing.title };
}
