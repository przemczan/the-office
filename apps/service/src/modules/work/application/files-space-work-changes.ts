import { Injectable } from "@nestjs/common";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import type { FilesSpaceChangeNotice } from "../domain/files-space-links.js";
import {
  changesEntryFor,
  withChange,
  type ChangedWork,
  type KeptFilesSpaceChanges,
} from "../domain/files-space-work-changes.js";
import { FilesSpaceWorkChangeRepository } from "../ports/files-space-work-change-repository.js";
import { TaskStageRunsNow } from "../ports/task-stage-runs-now.js";
import { ThreadTurns } from "../ports/thread-turns.js";

/**
 * Keeps the changes an Agent makes in the Files spaces for a Task or an Initiative, as its History
 * shows them (spec §2.17, "Changes on the work's History"): a Stage run's on one entry, another
 * Thread's on one entry per turn, by when the turn began as the Thread keeps it. Files notices each
 * change through the composition root; a user's own change and a chat's never come.
 */
@Injectable()
export class FilesSpaceWorkChanges {
  private readonly locks = new KeyedLocks();

  constructor(
    private readonly changes: FilesSpaceWorkChangeRepository,
    private readonly stageRunsNow: TaskStageRunsNow,
    private readonly turns: ThreadTurns,
  ) {}

  /** Keeps the change on its Stage run's entry, its turn's, or a new one. */
  async record(notice: FilesSpaceChangeNotice): Promise<void> {
    const work: ChangedWork = { kind: notice.work.kind, id: notice.work.id };
    await this.locks.run(`${work.kind}:${work.id}`, async () => {
      const runningStageRunId = await this.stageRunOf(work, notice.threadId);
      const [ofStageRun, latestOfThread, turnStartedAt] = await Promise.all([
        runningStageRunId === undefined
          ? undefined
          : this.changes.ofStageRun(work, runningStageRunId),
        runningStageRunId === undefined
          ? this.changes.latestOfThread(work, notice.threadId)
          : undefined,
        runningStageRunId === undefined ? this.turns.turnStartedAt(notice.threadId) : undefined,
      ]);
      const choice = changesEntryFor({
        runningStageRunId,
        ofStageRun,
        latestOfThread,
        turnStartedAt,
      });
      if (choice.kind === "append") {
        const kept = (ofStageRun ?? latestOfThread) as KeptFilesSpaceChanges;
        const changes = withChange(kept.changes, notice.change);
        if (changes.length !== kept.changes.length) {
          await this.changes.saveChanges(choice.id, changes);
        }
        return;
      }
      await this.changes.add({
        work,
        stageRunId: choice.stageRunId,
        threadId: notice.threadId,
        changes: [notice.change],
        madeBy: { kind: "person", roleKey: notice.roleKey },
        at: notice.at,
      });
    });
  }

  /** The work's entries, oldest first, for its History. */
  of(work: ChangedWork): Promise<readonly KeptFilesSpaceChanges[]> {
    return this.changes.of(work);
  }

  /** The Task's Stage run the Thread's session runs now; undefined for any other Thread. */
  private async stageRunOf(work: ChangedWork, threadId: string): Promise<string | undefined> {
    if (work.kind !== "task") return undefined;
    const run = (await this.stageRunsNow.unfinishedOf([work.id])).get(work.id);
    return run?.threadId === threadId ? run.id : undefined;
  }
}
