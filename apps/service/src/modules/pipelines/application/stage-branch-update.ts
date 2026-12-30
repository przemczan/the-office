import { Injectable } from "@nestjs/common";
import { baseWords } from "../domain/base-words.js";
import { asFlow } from "../domain/flow.js";
import { installFailure } from "../domain/script-stage-outcome.js";
import { failedInstall } from "../domain/stage-command-run.js";
import type { BranchUpdate } from "../domain/stage-commit.js";
import type { StageRun } from "../domain/stage-run.js";
import { StageRunRepository } from "../ports/stage-run-repository.js";
import { StageGit } from "./stage-git.js";
import { StageRunWaits } from "./stage-run-waits.js";
import { StageThreads } from "../ports/stage-threads.js";
import { TaskCommands } from "../ports/task-commands.js";
import { TaskGit } from "../ports/task-git.js";
import { TaskRecords, type TaskRecord } from "../ports/task-records.js";
import { TaskStagesRepository } from "../ports/task-stages-repository.js";

/** What the Agent who asked is answered. */
export interface StageBranchUpdateAnswer {
  readonly text: string;
  readonly isError: boolean;
}

const NOT_IN_A_STAGE = "This tool works in a running Stage of a Task, and this session is in none.";
const RESOLVING =
  "This Stage is merging the base already: resolve what it left, and The Office commits it.";

/**
 * An Agent's ask, mid-Stage, for the Task's branch to have what the base has (spec §2.3): The
 * Office commits the Stage's work so far and merges the base in, since Agents never change git.
 * The run records where that left the branch and the files it committed, so the Stage's end expects HEAD there; a conflict
 * stays in the worktree for the Agent, and the Stage's end commits the merge.
 */
@Injectable()
export class StageBranchUpdate {
  constructor(
    private readonly threads: StageThreads,
    private readonly runs: StageRunRepository,
    private readonly records: TaskRecords,
    private readonly taskStages: TaskStagesRepository,
    private readonly git: TaskGit,
    private readonly stageGit: StageGit,
    private readonly commands: TaskCommands,
    private readonly waits: StageRunWaits,
  ) {}

  async inSession(sessionId: string): Promise<StageBranchUpdateAnswer> {
    const taskId = await this.threads.taskInSession(sessionId);
    const run =
      taskId === undefined
        ? undefined
        : (await this.runs.list(taskId)).findLast(({ outcome }) => outcome === undefined);
    if (!run) return { text: NOT_IN_A_STAGE, isError: true };
    if (await this.mergesTheBaseFirst(run)) return { text: RESOLVING, isError: true };
    const task = await this.records.read(run.taskId);
    const projectId = task.project.id;
    if (!(await this.git.mergeInProgress(projectId, run.taskId))) {
      const message = await this.stageGit.commitMessageOf(
        run,
        task,
        `Work before updating from ${baseWords(task)}: ${task.title}`,
      );
      const commit = await this.git.commit(projectId, run.taskId, message);
      if (commit !== undefined) await this.stageGit.leaveAtCommit(run, task, commit);
    }
    const update = await this.git.updateFromBase(projectId, run.taskId, "leave");
    // A clean merge of the Initiative's branch before a conflict with the base moved HEAD too.
    const movedTo =
      update.kind === "updated" || update.kind === "conflicted" ? update.commit : undefined;
    if (movedTo !== undefined) await this.runs.saveHeadCommit(run.id, movedTo);
    return {
      text: `${answerTo(update, baseWords(task))}${await this.installed(update, task, run)}`,
      isError: update.kind === "failed",
    };
  }

  /** Whether the running Stage merges the base itself as it starts (spec §2.3.1). */
  private async mergesTheBaseFirst(run: StageRun): Promise<boolean> {
    const own = await this.taskStages.find(run.taskId);
    const stage = asFlow(own?.stages ?? []).find(({ key }) => key === run.stageKey);
    return stage?.kind === "agent" && stage.mergeBaseFirst === true;
  }

  /** Installs again after an update, whose changes may be the install inputs'. */
  private async installed(update: BranchUpdate, task: TaskRecord, run: StageRun): Promise<string> {
    if (update.kind !== "updated") return "";
    // The tool's caller waits for it, and only a restart stops an install, ending the call too.
    const { signal } = new AbortController();
    const failed = failedInstall(
      await this.commands.install(task.project.id, run.taskId, {
        signal,
        wait: this.waits.of(run),
      }),
    );
    return failed ? `\n\n${installFailure(failed)}` : "";
  }
}

/** `bases` names what the branch takes in (`baseWords`). */
function answerTo(update: BranchUpdate, bases: string): string {
  switch (update.kind) {
    case "up-to-date":
      return `The Task's branch is already up to date with ${bases}.`;
    case "updated":
      return `The Task's branch is now up to date with ${bases}, and your work so far is committed. Read again whatever you read before.`;
    case "conflicted":
      return `Merging ${update.from ?? bases} conflicts in these files, left with conflict markers in the worktree:\n${update.conflictedFiles.map((file) => `- ${file}`).join("\n")}\n\nResolve them by editing the files, keeping what both sides meant, and don't run git: The Office commits the merge when your Stage ends done, once no marker is left.`;
    case "failed":
      return `The Office couldn't update the Task's branch. git said: ${update.error}`;
  }
}
