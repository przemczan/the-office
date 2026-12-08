import { Injectable } from "@nestjs/common";
import { DISCARD_TASK_CHANGES_ACTION, RELEASE_WORKTREE_ACTION } from "@the-office/contracts";
import {
  allowedByConsultant,
  discardApprovalLines,
  gitStateOperationWords,
  releaseApprovalLines,
} from "../../../projects/index.js";
import {
  gitStateAuthorOf,
  TaskGitState,
  type TaskGitStateChange,
} from "../../application/task-git-state.js";
import { TaskService } from "../../application/task-service.js";
import type { Author } from "../../domain/author.js";
import {
  ProjectGitStateOperations,
  type GitStateOperationAuthor,
  type GitStateOperationRecord,
} from "../../ports/project-git-state-operations.js";
import { ProjectGitStates } from "../../ports/project-git-states.js";
import { toGitStateOperationResponse } from "../http/git-state-operation-response.js";
import { refusalOf } from "../office-tools/work-tool-answers.js";
import { handler, type AnyWorkActionHandler, type WorkCallFrom } from "./work-action-handler.js";

/** A Task's git-state operation once it ran: its record, and any words its answer carries. */
interface TaskGitStateDone {
  readonly record: GitStateOperationRecord;
  readonly heldWorktreeStays?: string;
}

/**
 * release_worktree and discard_task_changes (spec §5.5, "Git-state operations"): the handlers
 * `WorkOfficeActions` carries, each calling `TaskGitState`, its check the same judgement read only,
 * its approval card listing what goes (design agents-and-git-state §6). The route and the tool both
 * answer the operation's record.
 */
@Injectable()
export class TaskGitStateOfficeActions {
  constructor(
    private readonly gitState: TaskGitState,
    private readonly tasks: TaskService,
    private readonly states: ProjectGitStates,
    private readonly operations: ProjectGitStateOperations,
  ) {}

  handlers(): readonly AnyWorkActionHandler[] {
    return [this.releaseWorktree(), this.discardTaskChanges()];
  }

  private releaseWorktree(): AnyWorkActionHandler {
    return handler({
      action: RELEASE_WORKTREE_ACTION,
      handle: async ({ taskId, expectedHead, why }, by, from) =>
        this.done(
          await this.gitState.release(taskId, { expectedHead, why }, await this.authorOf(by, from)),
        ),
      response: async ({ record }: TaskGitStateDone) => toGitStateOperationResponse(record),
      words: async ({ record, heldWorktreeStays }) =>
        gitStateOperationWords(record, heldWorktreeStays),
      check: ({ taskId, expectedHead }) =>
        refusalWords(() => this.gitState.refusalsOfRelease(taskId, { expectedHead })),
      approvalLines: async (asked) => {
        const { folder, branch } = await this.worktreeOf(asked.taskId);
        return releaseApprovalLines(folder, branch, asked);
      },
    });
  }

  private discardTaskChanges(): AnyWorkActionHandler {
    return handler({
      action: DISCARD_TASK_CHANGES_ACTION,
      handle: async ({ taskId, expectedHead, paths, why }, by, from) =>
        this.done(
          await this.gitState.discard(
            taskId,
            { expectedHead, paths, why },
            await this.authorOf(by, from),
          ),
        ),
      response: async ({ record }: TaskGitStateDone) => toGitStateOperationResponse(record),
      words: async ({ record }) => gitStateOperationWords(record),
      check: ({ taskId, expectedHead, paths }) =>
        refusalWords(() => this.gitState.refusalsOfDiscard(taskId, { expectedHead, paths })),
      approvalLines: async (asked) => {
        const [task, { folder }] = await Promise.all([
          this.tasks.read(asked.taskId),
          this.worktreeOf(asked.taskId),
        ]);
        return discardApprovalLines({ kind: "task", title: task.title }, folder, asked);
      },
    });
  }

  /**
   * Who makes the operation: the user, or the person with their Thread, the Task it is on and the
   * users (or the Consultant) behind the call, by id and key only.
   */
  private async authorOf(
    by: Author,
    from: (() => Promise<WorkCallFrom>) | undefined,
  ): Promise<GitStateOperationAuthor> {
    const call = (await from?.()) ?? {};
    const author = gitStateAuthorOf(by, {
      ...(call.taskId !== undefined && { fromTaskId: call.taskId }),
      ...(call.threadId !== undefined && { threadId: call.threadId }),
    });
    return allowedByConsultant(author, call.allowedByConsultant);
  }

  /** The operation's record, read back by its id, as the route and the Agent's answer give it. */
  private async done(change: TaskGitStateChange): Promise<TaskGitStateDone> {
    const record = await this.operations.find(change.operationId);
    if (record === undefined) {
      throw new Error(`The git-state operation ${change.operationId} has no record.`);
    }
    return {
      record,
      ...(change.outcome === "done" &&
        change.heldWorktreeStays !== undefined && { heldWorktreeStays: change.heldWorktreeStays }),
    };
  }

  /** The Task's worktree folder and the branch it has checked out, as the card names them. */
  private async worktreeOf(
    taskId: string,
  ): Promise<{ readonly folder: string; readonly branch: string | null }> {
    const task = await this.tasks.read(taskId);
    const line = await this.states.worktreeLineOf(task.projectId, task.id);
    return line === null
      ? { folder: "(no worktree now)", branch: null }
      : { folder: line.folder, branch: line.head.branch };
  }
}

/** The check's refusal: every reason in one, or Work's own refusal, such as an unknown Task. */
async function refusalWords(
  refusals: () => Promise<readonly string[]>,
): Promise<string | undefined> {
  let reasons: readonly string[] = [];
  const refused = await refusalOf(async () => {
    reasons = await refusals();
  });
  return refused ?? (reasons.length === 0 ? undefined : reasons.join(" "));
}
