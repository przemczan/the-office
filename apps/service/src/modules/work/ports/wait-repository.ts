import type { Author } from "../domain/author.js";
import type { WaitAdded, WaitRemoved } from "../domain/wait-events.js";
import type { RecordWait, WaitChange, WaitChanged, WaitRecord } from "../domain/waits-for.js";

/** A wait added or removed, as saved, with the two records it joins as they were read. */
export interface WaitSaved<Event extends WaitAdded | WaitRemoved> extends WaitChanged<Event> {
  readonly waiting: WaitRecord;
  readonly waitsFor: WaitRecord;
}

/** Every wait, and every record one names, by id (`WaitRecord`). */
export interface EveryWait {
  readonly waits: readonly RecordWait[];
  readonly records: ReadonlyMap<string, WaitRecord>;
}

/** Where the waits between Ideas and Initiatives are kept (spec 2.1.4, "Waits for"). */
export abstract class WaitRepository {
  /**
   * `waitingId` waits for `waitsForId` (`addWait`), checked and written in the dependencies' hold
   * with its History line; throws WaitRefused with the reasons.
   */
  abstract add(
    waitingId: string,
    waitsForId: string,
    by: Author,
    at: Date,
  ): Promise<WaitSaved<WaitAdded>>;

  /** `waitingId` no longer waits for `waitsForId` (`removeWait`), as `add` is written. */
  abstract remove(
    waitingId: string,
    waitsForId: string,
    by: Author,
    at: Date,
  ): Promise<WaitSaved<WaitRemoved>>;

  /** The Idea or Initiative of the id as waits read it; undefined for any other id. */
  abstract record(id: string): Promise<WaitRecord | undefined>;

  /** The Ideas and Initiatives of these ids as waits read them, by id; any other id left out. */
  abstract records(ids: readonly string[]): Promise<ReadonlyMap<string, WaitRecord>>;

  /** Every wait, the oldest added first, with the records they name. */
  abstract all(): Promise<EveryWait>;

  /** The waits the record has or is waited for by, the oldest added first, with the records they name. */
  abstract touching(recordId: string): Promise<EveryWait>;

  /**
   * For each of `initiativeIds` held back by a wait, the records it waits for that still hold it
   * (`holds`), in the order the waits were added; an Initiative held by none is left out.
   */
  abstract holdingFor(
    initiativeIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly WaitRecord[]>>;

  /** The History lines of the Idea's or the Initiative's waits, the oldest first. */
  abstract changesOf(recordId: string): Promise<readonly WaitChange[]>;
}
