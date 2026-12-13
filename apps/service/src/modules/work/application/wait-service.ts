import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import type { Author } from "../domain/author.js";
import { taskHasStarted } from "../domain/initiative-changes.js";
import type { WaitAdded, WaitRemoved } from "../domain/wait-events.js";
import {
  readyRecords,
  waitsOfRecord,
  type ReadyRecord,
  type RecordWaits,
  type WaitChange,
  type WaitRecord,
} from "../domain/waits-for.js";
import { TaskRepository } from "../ports/task-repository.js";
import { WaitRepository, type EveryWait, type WaitSaved } from "../ports/wait-repository.js";

/**
 * The waits between Ideas and Initiatives (spec 2.1.4, "Waits for"): each change saved first, with
 * its History line, and its event published after.
 */
@Injectable()
export class WaitService {
  constructor(
    private readonly repository: WaitRepository,
    private readonly tasks: TaskRepository,
    private readonly events: EventBus,
  ) {}

  /** `waitingId` waits for `waitsForId`; refused with WaitRefused and every reason. */
  async addWait(waitingId: string, waitsForId: string, by: Author): Promise<WaitSaved<WaitAdded>> {
    const saved = await this.repository.add(waitingId, waitsForId, by, new Date());
    await this.events.publish(saved.event);
    return saved;
  }

  /** `waitingId` no longer waits for `waitsForId`; refused with WaitRefused and the reason. */
  async removeWait(
    waitingId: string,
    waitsForId: string,
    by: Author,
  ): Promise<WaitSaved<WaitRemoved>> {
    const saved = await this.repository.remove(waitingId, waitsForId, by, new Date());
    await this.events.publish(saved.event);
    return saved;
  }

  /** The Idea or Initiative of the id as waits read it; undefined for any other id. */
  record(id: string): Promise<WaitRecord | undefined> {
    return this.repository.record(id);
  }

  /** Every wait, across Projects, the oldest added first, with the records they join. */
  waits(): Promise<EveryWait> {
    return this.repository.all();
  }

  /**
   * For each of `initiativeIds`, the records it waits for that still hold it back; one held by none
   * is left out.
   */
  holdingFor(
    initiativeIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly WaitRecord[]>> {
    return this.repository.holdingFor(initiativeIds);
  }

  /** What the Idea or Initiative waits for and what waits for it, Done and Dropped ones kept. */
  async waitsOf(recordId: string): Promise<RecordWaits> {
    const { waits, records } = await this.repository.touching(recordId);
    return waitsOfRecord(recordId, waits, records);
  }

  /**
   * The new Ideas whose every wait is met, ready to shape (spec 2.7, "Ready to shape and ready to
   * start on Now"); one that never waited is left out.
   */
  async readyToShape(): Promise<readonly ReadyRecord[]> {
    const { waits, records } = await this.repository.all();
    return readyRecords(waits, records).filter(
      ({ kind, state }) => kind === "idea" && state === "new",
    );
  }

  /**
   * The active Initiatives whose every wait is met and none of whose Tasks has started, ready to
   * start; one that never waited, or is archived, is left out.
   */
  async readyToStart(): Promise<readonly ReadyRecord[]> {
    const { waits, records } = await this.repository.all();
    const ready = readyRecords(waits, records).filter(
      ({ kind, state, archived }) => kind === "initiative" && state === "active" && !archived,
    );
    if (ready.length === 0) return [];
    const started = new Set(
      (await this.tasks.inInitiatives(ready.map(({ id }) => id)))
        .filter(taskHasStarted)
        .flatMap(({ initiativeId }) => initiativeId ?? []),
    );
    return ready.filter(({ id }) => !started.has(id));
  }

  /** The History lines of the Idea's or the Initiative's waits, the oldest first. */
  changesOf(recordId: string): Promise<readonly WaitChange[]> {
    return this.repository.changesOf(recordId);
  }
}
