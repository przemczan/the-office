import { Injectable } from "@nestjs/common";
import { handoverNoteMentions } from "../domain/files-space-mentions.js";
import { STARTED_STATES } from "../domain/task-states.js";
import { StageResults } from "../ports/stage-results.js";
import { TaskRepository } from "../ports/task-repository.js";
import { WorkFilesSpaceMentions } from "../ports/work-files-space-mentions.js";

/**
 * Records the Mentions of a Task's Handover notes once each Stage run ended, keyed by the run
 * (spec §5.3, "The Files space's first migrations"), rather than with the note itself, which
 * Pipelines keeps. Each call records every ended run not recorded yet, so a call repeated records
 * nothing new and a missed one is caught up by the next.
 */
@Injectable()
export class HandoverNoteMentions {
  constructor(
    private readonly stageResults: StageResults,
    private readonly mentions: WorkFilesSpaceMentions,
    private readonly tasks: TaskRepository,
  ) {}

  /** Records the Mentions of the Task's Handover notes not recorded yet: on a Stage run's end. */
  async recordFor(taskId: string): Promise<void> {
    const [{ handoverNotes }, recorded] = await Promise.all([
      this.stageResults.ofTask(taskId),
      this.mentions.recordedStageRuns(taskId),
    ]);
    const mentions = handoverNoteMentions(taskId, handoverNotes, recorded);
    if (mentions.length > 0) await this.mentions.addHandoverNoteMentions(mentions);
  }

  /** Catches up every started Task's, as The Office starts, for runs that ended while it was down. */
  async recordForStarted(): Promise<void> {
    const started = await this.tasks.summariesIn(STARTED_STATES);
    for (const { id } of started) await this.recordFor(id);
  }
}
