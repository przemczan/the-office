import { Injectable } from "@nestjs/common";
import { PromptTemplates, type PromptTexts } from "../../prompt-templates/index.js";
import {
  BRANCH_NEWS,
  branchKept,
  branchMovedWords,
  branchUpdateWords,
  headProblem,
  pushFailedWords,
  type ExpectedHead,
} from "../domain/stage-commit.js";
import { baseWords } from "../domain/base-words.js";
import { discardsEdits } from "../domain/stage-interruption.js";
import type { StageInterruption, StageOutcome, StageRun } from "../domain/stage-run.js";
import { StageRunRepository } from "../ports/stage-run-repository.js";
import { TaskGit } from "../ports/task-git.js";
import { TaskRecords, type TaskRecord } from "../ports/task-records.js";
import type { StageWork } from "./stage-runner.js";

/** The run of a Stage of any kind, with the Task's runs before it. */
type StageAt = Pick<StageWork, "run" | "earlierRuns">;

/** Where a Stage starts from, or why it can't start. */
export interface StageStart {
  readonly expected: ExpectedHead;
  /** The run's failure when HEAD moved somewhere only the user can judge; the Stage doesn't start. */
  readonly refusal: StageOutcome | undefined;
  /** What the Stage's Agent should know of how the branch changed since the last Stage. */
  readonly branchNews: string | undefined;
}

/**
 * The git The Office does around every Stage (spec §5.5): HEAD and the Task's branch checked
 * before and after it, against where The Office last left them, and the Stage's work committed.
 * Each run records where it left the branch, so the next Stage knows where to expect it.
 */
@Injectable()
export class StageGit {
  constructor(
    private readonly git: TaskGit,
    private readonly runs: StageRunRepository,
    private readonly records: TaskRecords,
    private readonly promptTemplates: PromptTemplates,
  ) {}

  /**
   * Where the Stage expects HEAD, the Task's first Stage bringing the branch to the base first:
   * planning made it, maybe long ago. Not where The Office left it, HEAD is taken as it is when the
   * user said to keep it or it moved along the base; any other move refuses the Stage (spec §2.3).
   */
  async start(work: StageAt, task: TaskRecord): Promise<StageStart> {
    const prompts = await this.promptTemplates.textsOf([BRANCH_NEWS]);
    const updateNews = await this.updatedForFirstStage(prompts, work, task);
    const expected = await this.expectedHead(work, task);
    const head = await this.git.head(task.project.id, work.run.taskId);
    const problem = headProblem(expected, head);
    if (problem === undefined) return { expected, refusal: undefined, branchNews: updateNews };
    if (head.branch === expected.branch && (await this.takesMove(work, task, expected))) {
      return {
        expected: { ...expected, commit: head.commit },
        refusal: undefined,
        branchNews: branchMovedWords(prompts, expected.commit, head.commit),
      };
    }
    await this.leaveAt(work.run, expected);
    return {
      expected,
      branchNews: undefined,
      refusal: {
        status: "failed",
        error: `The Task's worktree isn't where The Office left it: ${problem}. The Stage didn't start.`,
        branchMoved: true,
      },
    };
  }

  /** Brings the branch to the base before the Task's first Stage; what its Agent should know. */
  private async updatedForFirstStage(
    prompts: PromptTexts,
    { run, earlierRuns }: StageAt,
    task: TaskRecord,
  ): Promise<string | undefined> {
    if (earlierRuns.some(({ headCommit }) => headCommit !== undefined)) return undefined;
    const update = await this.git.updateFromBase(task.project.id, run.taskId, "give-back");
    return branchUpdateWords(prompts, update, baseWords(task));
  }

  private async takesMove(
    { run, earlierRuns }: StageAt,
    task: TaskRecord,
    expected: ExpectedHead,
  ): Promise<boolean> {
    if (branchKept(earlierRuns)) return true;
    return this.git.movedAlongBase(task.project.id, run.taskId, expected.commit);
  }

  /**
   * How HEAD differs from where The Office left it, or undefined when it is there. On a
   * difference the run keeps the expected commit, so the Stages after it expect the same place.
   */
  async checkHead(
    run: StageRun,
    task: TaskRecord,
    expected: ExpectedHead,
  ): Promise<string | undefined> {
    const problem = headProblem(expected, await this.git.head(task.project.id, run.taskId));
    if (problem) await this.leaveAt(run, expected);
    return problem;
  }

  /** Where the run expects HEAD now: as it began, unless its Agent's branch update moved it. */
  async afterTurn(run: StageRun, expected: ExpectedHead): Promise<ExpectedHead> {
    const runs = await this.runs.list(run.taskId);
    const left = runs.find(({ id }) => id === run.id)?.headCommit;
    return left === undefined ? expected : { ...expected, commit: left };
  }

  /**
   * Commits every change in the worktree with `stageMessage`, or the message `commitMessageOf`
   * chooses over it, and records where the branch is now with the files the commit changed; a
   * Publishing Task's branch is pushed after it. Answers why that push failed, for the outcome.
   */
  async commit(
    run: StageRun,
    task: TaskRecord,
    expected: ExpectedHead,
    stageMessage: string,
  ): Promise<string | undefined> {
    const message = await this.commitMessageOf(run, task, stageMessage);
    const commit = await this.git.commit(task.project.id, run.taskId, message);
    if (commit === undefined) await this.leaveAt(run, expected);
    else await this.leaveAtCommit(run, task, commit);
    if (!task.publishingTask) return undefined;
    const push = await this.git.pushPublishingBranch(task.project.id, run.taskId);
    return pushFailedWords(push, task.worktree.branch);
  }

  /**
   * The message a commit of the run's work gets: `stageMessage`, or a Publishing Task's own commit
   * message once written, as its commits reach the base as they are (spec §2.3.4). It is read again
   * here, since the Agent may have written it after `task` was read.
   */
  async commitMessageOf(run: StageRun, task: TaskRecord, stageMessage: string): Promise<string> {
    if (!task.publishingTask) return stageMessage;
    const { commitMessage } = await this.records.read(run.taskId);
    return commitMessage.written ? commitMessage.text : stageMessage;
  }

  /**
   * Drops what the run left uncommitted, as for a Stage the user stopped, and records that it left
   * the branch where it found it. Returns the dropped paths.
   */
  async discard(
    run: StageRun,
    task: TaskRecord,
    expected: ExpectedHead,
  ): Promise<readonly string[]> {
    const discarded = await this.git.discard(task.project.id, run.taskId);
    await this.leaveAt(run, expected);
    return discarded;
  }

  /**
   * Ends an interrupted run's edits as the interruption says, committing nothing: discarded after
   * the user's Stop, kept after a Pause, the fire alarm or a restart. Returns the discarded paths.
   */
  async settleInterrupted(
    run: StageRun,
    task: TaskRecord,
    expected: ExpectedHead,
    interruption: StageInterruption,
  ): Promise<readonly string[]> {
    if (discardsEdits(interruption)) return this.discard(run, task, expected);
    await this.leaveAt(run, expected);
    return [];
  }

  /**
   * Ends the edits of a run The Office left running as it stopped, found as it starts again, as
   * `interruption` says, from where the run expected HEAD.
   */
  async settleLeftRunning(
    work: StageAt,
    task: TaskRecord,
    interruption: StageInterruption,
  ): Promise<readonly string[]> {
    const expected = await this.expectedHead(work, task);
    return this.settleInterrupted(work.run, task, expected, interruption);
  }

  /**
   * Ends the Task's held run for the user's Restart from… (spec §2.4.5): drops the uncommitted
   * edits Pause kept, from where the run expected HEAD. Returns the dropped paths.
   */
  async discardHeld(work: StageAt, task: TaskRecord): Promise<readonly string[]> {
    return this.settleLeftRunning(work, task, "stop");
  }

  /**
   * Resets the Task's branch to its freshly fetched base for a Start over, its old head kept under
   * `keptRef` (spec §2.4.5); answers the branch it was reset to.
   */
  async resetForStartOver(task: TaskRecord, taskId: string, keptRef: string): Promise<string> {
    const { resetTo } = await this.git.resetBranchToBase(task.project.id, taskId, keptRef);
    return resetTo;
  }

  /** Records that the run left the branch at `expected`, committing nothing more. */
  async leaveAt(run: StageRun, expected: ExpectedHead): Promise<void> {
    const changedFiles = await this.committedSoFar(run);
    await this.runs.saveLeftBranch(run.id, { headCommit: expected.commit, changedFiles });
  }

  /**
   * Records that the run left the branch at `commit`, The Office's commit of its work, with the
   * files its commits changed; a merge's are those its resolution changed.
   */
  async leaveAtCommit(run: StageRun, task: TaskRecord, commit: string): Promise<void> {
    const committed = await this.git.committedPaths(task.project.id, run.taskId, commit);
    const changedFiles = [...new Set([...(await this.committedSoFar(run)), ...committed])];
    await this.runs.saveLeftBranch(run.id, { headCommit: commit, changedFiles });
  }

  /** The files the run's earlier commits changed, as its Agent's branch update makes one. */
  private async committedSoFar(run: StageRun): Promise<readonly string[]> {
    const runs = await this.runs.list(run.taskId);
    return runs.find(({ id }) => id === run.id)?.changedFiles ?? [];
  }

  /**
   * The Task's branch at the commit The Office last left it at; at the Task's first Stage, where
   * planning left it.
   */
  private async expectedHead(
    { run, earlierRuns }: StageAt,
    task: TaskRecord,
  ): Promise<ExpectedHead> {
    // A run's own record, on one The Office left running, is its Agent's branch update.
    const left =
      run.headCommit ??
      earlierRuns.findLast(({ headCommit }) => headCommit !== undefined)?.headCommit;
    const commit = left ?? (await this.git.head(task.project.id, run.taskId)).commit;
    return { commit, branch: task.worktree.branch };
  }
}
