import { Inject, Injectable } from "@nestjs/common";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { forgettingReads } from "../../../../platform/database/read-scope.js";
import type { Author } from "../../domain/author.js";
import type { WaitAdded, WaitRemoved } from "../../domain/wait-events.js";
import {
  addWait,
  removeWait,
  type RecordWait,
  type WaitChange,
  type WaitChanged,
  type WaitRecord,
  type WaitsHeld,
} from "../../domain/waits-for.js";
import { WaitRepository, type EveryWait, type WaitSaved } from "../../ports/wait-repository.js";
import {
  deleteWait,
  everyWait,
  holdingWaitsOf,
  insertWait,
  waitChangesOf,
  waitRecords,
  waitsHeld,
  waitsTouching,
} from "./wait-rows.js";
import { canBeRowId, holdDependencies, type Transaction } from "./work-rows.js";

@Injectable()
export class PostgresWaitRepository extends WaitRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  add(waitingId: string, waitsForId: string, by: Author, at: Date): Promise<WaitSaved<WaitAdded>> {
    return this.changeHeld(
      (held) => addWait(held, waitingId, waitsForId, by, at),
      async (transaction, { wait, change }) => insertWait(transaction, wait, change),
    );
  }

  remove(
    waitingId: string,
    waitsForId: string,
    by: Author,
    at: Date,
  ): Promise<WaitSaved<WaitRemoved>> {
    return this.changeHeld(
      (held) => removeWait(held, waitingId, waitsForId, by, at),
      async (transaction, { wait, change }) => deleteWait(transaction, wait, change),
    );
  }

  async record(id: string): Promise<WaitRecord | undefined> {
    return (await waitRecords(this.database, [id])).get(id);
  }

  records(ids: readonly string[]): Promise<ReadonlyMap<string, WaitRecord>> {
    return waitRecords(this.database, ids);
  }

  async all(): Promise<EveryWait> {
    return this.withRecords(await everyWait(this.database));
  }

  async touching(recordId: string): Promise<EveryWait> {
    if (!canBeRowId(recordId)) return { waits: [], records: new Map() };
    return this.withRecords(await waitsTouching(this.database, recordId));
  }

  holdingFor(
    initiativeIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly WaitRecord[]>> {
    return holdingWaitsOf(this.database, initiativeIds);
  }

  changesOf(recordId: string): Promise<readonly WaitChange[]> {
    return waitChangesOf(this.database, recordId);
  }

  private async withRecords(waits: RecordWait[]): Promise<EveryWait> {
    const ids = new Set(waits.flatMap(({ waiting, waitsFor }) => [waiting.id, waitsFor.id]));
    return { waits, records: await waitRecords(this.database, [...ids]) };
  }

  /**
   * Decides the change on every record, wait and Task read in the dependencies' hold, so the cycle
   * check and the write are one step (spec 2.1.4, "Waits for"), then saves it.
   */
  private changeHeld<Event extends WaitAdded | WaitRemoved>(
    decide: (held: WaitsHeld) => WaitChanged<Event>,
    save: (transaction: Transaction, changed: WaitChanged<Event>) => Promise<void>,
  ): Promise<WaitSaved<Event>> {
    return forgettingReads(() =>
      this.database.transaction(async (transaction) => {
        await holdDependencies(transaction);
        const held = await waitsHeld(transaction);
        const changed = decide(held);
        await save(transaction, changed);
        const waiting = held.records.get(changed.wait.waiting.id);
        const waitsFor = held.records.get(changed.wait.waitsFor.id);
        if (!waiting || !waitsFor) throw new Error("A wait names a record The Office didn't read.");
        return { ...changed, waiting, waitsFor };
      }),
    );
  }
}
