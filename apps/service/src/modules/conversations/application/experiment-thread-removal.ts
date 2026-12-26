import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { ThreadDeleted } from "../domain/conversation-events.js";
import type { Thread } from "../domain/thread.js";
import { ThreadRepository } from "../ports/thread-repository.js";
import { ThreadRunner } from "./thread-runner.js";

/**
 * Deletes an Experiment's Threads as the Experiment is removed (spec §2.21, "What is kept"), as a
 * chat's are: whatever session runs is ended and its files go with it. They hold no Decision,
 * Proposal or image to close first, as none is ever opened there.
 */
@Injectable()
export class ExperimentThreadRemoval {
  constructor(
    private readonly repository: ThreadRepository,
    private readonly runner: ThreadRunner,
    private readonly events: EventBus,
  ) {}

  /** Deletes every Thread of the Experiment; nothing for one with none. */
  async removeOf(experimentId: string): Promise<void> {
    const threads = await this.repository.listIn({ kind: "experiment", experimentId });
    for (const thread of threads) await this.removeOne(thread);
  }

  private async removeOne(thread: Thread): Promise<void> {
    await this.runner.endForDeletion(thread);
    if (await this.repository.remove(thread.id)) {
      await this.events.publish(new ThreadDeleted(thread, new Date()));
    }
  }
}
