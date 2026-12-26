import { Injectable } from "@nestjs/common";
import type { Project } from "../domain/project.js";
import type { BranchUpdate, ConflictHandling } from "../domain/branch-update.js";
import { mergeMessage } from "../domain/resolve.js";
import { ExistingBranchUnusable } from "../domain/task-base.js";
import { Git, GitCommandFailed } from "../ports/git.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import { Worktrees } from "./worktrees.js";

/** The worktree has changes not committed, which a reset of its branch would discard. */
export class UncommittedChangesInWorktree extends Error {
  constructor(readonly worktreePath: string) {
    super(`The Task's worktree ${worktreePath} has changes not committed.`);
    this.name = "UncommittedChangesInWorktree";
  }
}

/**
 * How a Task's branch stands to its bases once fetched, its Initiative's branch and the base
 * branch (spec §2.3, "The Task's branch keeps up with the base"; "A branch moved outside The
 * Office").
 */
@Injectable()
export class BranchUpdates {
  constructor(
    private readonly git: Git,
    private readonly commands: ProjectCommandRunner,
    private readonly worktrees: Worktrees,
  ) {}

  /**
   * Brings the Task's branch to each of its fresh bases in turn, its Initiative's branch first when
   * it has one, then the base branch: a fast-forward when it has nothing of its own, one merge
   * commit otherwise. The first merge that conflicts ends it, given back or left in the worktree
   * for an Agent, as `onConflict` says, with where an earlier clean merge left HEAD; one left there
   * earlier is reported as it is.
   */
  async update(
    project: Project,
    taskId: string,
    onConflict: ConflictHandling,
  ): Promise<BranchUpdate> {
    const variables = this.commands.variablesFor(project.environment);
    const worktree = await this.worktrees.open(project, taskId);
    return this.git
      .exclusively(project.path, async (): Promise<BranchUpdate> => {
        const inProgress = await this.git.mergeConflicts(worktree.path);
        if (inProgress.length > 0) return { kind: "conflicted", conflictedFiles: inProgress };
        let moved: string | undefined;
        for (const base of await this.worktrees.freshBases(project, taskId, variables)) {
          const { commit: head } = await this.git.head(worktree.path);
          if (await this.git.contains(project.path, head, base.commit)) continue;
          if (await this.git.contains(project.path, base.commit, head)) {
            await this.git.fastForward(worktree.path, base.commit, variables);
            moved = base.commit;
            continue;
          }
          const message = mergeMessage(base.name, worktree.branch);
          const merge = await this.git.merge(worktree.path, base.commit, message, variables);
          if (merge.kind === "merged") {
            moved = merge.commit;
            continue;
          }
          if (onConflict === "give-back") await this.git.abortMerge(worktree.path, variables);
          return {
            kind: "conflicted",
            conflictedFiles: merge.conflictedFiles,
            from: base.name.branch,
            ...(moved === undefined ? {} : { commit: moved }),
          };
        }
        return moved === undefined ? { kind: "up-to-date" } : { kind: "updated", commit: moved };
      })
      .catch((error: unknown) => {
        if (error instanceof GitCommandFailed) return { kind: "failed", error: error.detail };
        if (error instanceof ExistingBranchUnusable) {
          return { kind: "failed", error: error.message };
        }
        throw error;
      });
  }

  /**
   * Resets the Task's branch to its first fresh base, its Target branch, its Initiative's branch or
   * else the base branch, with its starting change again (`Worktrees.startPointOn`), for a Start
   * over (spec §2.4.5) or a changed Target branch: its head now is kept under the local ref
   * `keptRef` first. In the Task's worktree, when it has one, uncommitted changes go (refused with
   * UncommittedChangesInWorktree when `refuseUncommittedChanges`) and ignored files stay; without
   * one, only the branch moves. Answers the base's name and the commit the branch is at now.
   */
  async resetToBase(
    project: Project,
    taskId: string,
    keptRef: string,
    { refuseUncommittedChanges = false }: { readonly refuseUncommittedChanges?: boolean } = {},
  ): Promise<{ readonly resetTo: string; readonly commit: string }> {
    const variables = this.commands.variablesFor(project.environment);
    const branchRef = `refs/heads/${await this.worktrees.branchOf(project, taskId)}`;
    const worktree = (await this.worktrees.exists(project, taskId))
      ? this.worktrees.pathOf(project, taskId)
      : undefined;
    return this.git.exclusively(project.path, async () => {
      if (
        worktree &&
        refuseUncommittedChanges &&
        (await this.git.hasUncommittedChanges(worktree, variables))
      ) {
        throw new UncommittedChangesInWorktree(worktree);
      }
      const [base] = await this.worktrees.freshBases(project, taskId, variables);
      if (!base) throw new Error(`The Task ${taskId} has no base to reset its branch to.`);
      const commit = await this.worktrees.startPointOn(project, taskId, base);
      const head = await this.git.findCommit(project.path, branchRef);
      if (head === undefined) {
        await this.git.setRef(project.path, branchRef, commit);
      } else {
        // A ref already kept under this name (a second reset with no Stage run between) keeps the
        // head it named: the branch is at its base since.
        if ((await this.git.findCommit(project.path, keptRef)) === undefined) {
          await this.git.createRef(project.path, keptRef, head);
        }
        await this.git.moveRef(project.path, branchRef, commit, head);
      }
      // With the branch moved, the worktree's files differ from its HEAD: discarding them takes
      // the worktree to the base, as a hard reset would.
      if (worktree) await this.git.discard(worktree, variables);
      return { resetTo: base.name.branch, commit };
    });
  }

  /** Whether the worktree holds a merge with files still conflicted in git's records. */
  async mergeInProgress(project: Project, taskId: string): Promise<boolean> {
    const conflicted = await this.git.mergeConflicts(this.worktrees.pathOf(project, taskId));
    return conflicted.length > 0;
  }

  /**
   * Whether HEAD descends from `from` and is in the history of one of the Task's bases, its
   * Initiative's branch or the base branch, with nothing uncommitted. A base that can't be fetched
   * proves nothing, so the answer is no. HEAD at the commit The Office last moved the worktree to
   * (`Worktrees.movedToRefOf`) moved along its base too: a fix Task's Publish moving a Publishing
   * Task's, or a Publish a branch Task's end giving a held Task's worktree its branch back, whose
   * uncommitted edits Pause kept and the checkout carried over.
   */
  async movedAlongBase(project: Project, taskId: string, from: string): Promise<boolean> {
    const variables = this.commands.variablesFor(project.environment);
    const worktree = this.worktrees.pathOf(project, taskId);
    try {
      const bases = await this.git.exclusively(project.path, () =>
        this.worktrees.freshBases(project, taskId, variables),
      );
      const { commit } = await this.git.head(worktree);
      const [descends, inBases, movedTo, uncommitted] = await Promise.all([
        this.git.contains(project.path, commit, from),
        Promise.all(bases.map((base) => this.git.contains(project.path, base.commit, commit))),
        this.worktrees.movedToOf(project, taskId),
        this.git.hasUncommittedChanges(worktree, variables),
      ]);
      return descends && ((inBases.includes(true) && !uncommitted) || movedTo === commit);
    } catch (error) {
      if (error instanceof GitCommandFailed || error instanceof ExistingBranchUnusable) {
        return false;
      }
      throw error;
    }
  }
}
