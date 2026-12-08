import { Injectable } from "@nestjs/common";
import {
  DETACH_OFFICE_CLONE_ACTION,
  DISCARD_CLONE_CHANGES_ACTION,
  FAST_FORWARD_BRANCH_ACTION,
} from "@the-office/contracts";
import {
  GitStateOperations,
  type GitStateOperationAnswer,
} from "../../application/git-state-operations.js";
import { ProjectService } from "../../application/project-service.js";
import {
  gitStateAuthorOf,
  type GitStateOperationAuthor,
  type GitStateOperationRecord,
} from "../../domain/git-state-operation.js";
import {
  allowedByConsultant,
  detachApprovalLines,
  discardApprovalLines,
  FAST_FORWARD_SUBJECTS_SHOWN,
  fastForwardApprovalLines,
  gitStateOperationWords,
} from "../../domain/git-state-operation-words.js";
import { ProjectNotFound } from "../../domain/project-not-found.js";
import { ProjectRefused } from "../../domain/project-refused.js";
import { toGitStateOperationResponse } from "../http/git-state-operation-response.js";
import { handler, type AnyProjectActionHandler, type Caller } from "./project-action-handler.js";

/**
 * discard_clone_changes, detach_office_clone and fast_forward_branch (spec §5.5, "Git-state
 * operations"): the handlers `ProjectOfficeActions` carries, each calling `GitStateOperations`, its
 * check the same judgement read only, its approval card listing what goes (design
 * agents-and-git-state §6). The route and the tool both answer the operation's record; a refusal is
 * a ProjectRefused, answered 422.
 */
@Injectable()
export class ProjectGitStateOfficeActions {
  constructor(
    private readonly operations: GitStateOperations,
    private readonly projects: ProjectService,
  ) {}

  handlers(): readonly AnyProjectActionHandler[] {
    return [this.discardCloneChanges(), this.detachOfficeClone(), this.fastForwardBranch()];
  }

  private discardCloneChanges(): AnyProjectActionHandler {
    return handler({
      action: DISCARD_CLONE_CHANGES_ACTION,
      handle: async ({ projectId, expectedHead, paths, why }, caller) =>
        this.recordOf(
          await this.operations.discardCloneChanges(
            projectId,
            { expectedHead, paths },
            { why, author: await authorOf(caller) },
          ),
        ),
      response: toGitStateOperationResponse,
      words: (record: GitStateOperationRecord) => gitStateOperationWords(record),
      check: ({ projectId, expectedHead, paths }) =>
        refusalWords(() =>
          this.operations.discardCloneChangesRefusals(projectId, { expectedHead, paths }),
        ),
      approvalLines: async (asked) => {
        const [project, { folder }] = await Promise.all([
          this.projects.read(asked.projectId),
          this.operations.ownCheckoutOf(asked.projectId),
        ]);
        return discardApprovalLines(
          { kind: "office-clone", projectName: project.name },
          folder,
          asked,
        );
      },
    });
  }

  private detachOfficeClone(): AnyProjectActionHandler {
    return handler({
      action: DETACH_OFFICE_CLONE_ACTION,
      handle: async ({ projectId, expectedHead, why }, caller) =>
        this.recordOf(
          await this.operations.detachOfficeClone(
            projectId,
            { expectedHead },
            { why, author: await authorOf(caller) },
          ),
        ),
      response: toGitStateOperationResponse,
      words: (record: GitStateOperationRecord) => gitStateOperationWords(record),
      check: ({ projectId, expectedHead }) =>
        refusalWords(() => this.operations.detachOfficeCloneRefusals(projectId, { expectedHead })),
      approvalLines: async (asked) => {
        const { folder, branch } = await this.operations.ownCheckoutOf(asked.projectId);
        return detachApprovalLines(folder, branch, asked);
      },
    });
  }

  private fastForwardBranch(): AnyProjectActionHandler {
    return handler({
      action: FAST_FORWARD_BRANCH_ACTION,
      handle: async ({ projectId, branch, from, to, why }, caller) =>
        this.recordOf(
          await this.operations.fastForwardBranch(
            projectId,
            { branch, from, to },
            { why, author: await authorOf(caller) },
          ),
        ),
      response: toGitStateOperationResponse,
      words: (record: GitStateOperationRecord) => gitStateOperationWords(record),
      check: ({ projectId, branch, from, to }) =>
        refusalWords(() =>
          this.operations.fastForwardBranchRefusals(projectId, { branch, from, to }),
        ),
      approvalLines: async (asked) =>
        fastForwardApprovalLines(
          asked,
          await this.operations.commitsBetween(asked.projectId, asked, FAST_FORWARD_SUBJECTS_SHOWN),
        ),
    });
  }

  /** The operation's record, read back by its id; refused, nothing changed, as a ProjectRefused. */
  private async recordOf(answer: GitStateOperationAnswer): Promise<GitStateOperationRecord> {
    if (answer.outcome === "refused") throw new ProjectRefused([...answer.reasons]);
    const record = await this.operations.find(answer.operationId);
    if (record === undefined) {
      throw new Error(`The git-state operation ${answer.operationId} has no record.`);
    }
    return record;
  }
}

/**
 * Who makes the operation: the user, or the person with their Thread and the users (or the
 * Consultant) behind the call, by id and key only.
 */
async function authorOf(caller: Caller): Promise<GitStateOperationAuthor> {
  const [actedBy, from] = await Promise.all([caller.actedBy(), caller.from?.()]);
  const author = gitStateAuthorOf(
    actedBy,
    from?.threadId === undefined ? {} : { threadId: from.threadId },
  );
  return allowedByConsultant(author, from?.allowedByConsultant);
}

/** The check's refusal: every reason in one, or an unknown Project's words. */
async function refusalWords(
  refusals: () => Promise<readonly string[]>,
): Promise<string | undefined> {
  try {
    const reasons = await refusals();
    return reasons.length === 0 ? undefined : reasons.join(" ");
  } catch (error) {
    if (error instanceof ProjectNotFound) return error.message;
    throw error;
  }
}
