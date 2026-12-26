import type {
  InstalledApp,
  InstalledAppChange,
  RemovedInstalledApp,
} from "../domain/installed-app.js";
import type { LookOperation, Operation } from "../domain/operations.js";
import type { ListedEntry, OperationEntry, RecordEntry, RecordShows } from "../domain/record.js";
import type { UserMention } from "../domain/server.js";

/** Who removes an Installed app, when, and the entries that end its record. */
export interface InstalledAppRemoval {
  readonly serverName: string;
  readonly removedAt: Date;
  readonly removedBy: UserMention;
  /** From the app as it is removed, held for the transaction. */
  readonly entriesOf: (app: InstalledApp) => readonly RecordEntry[];
}

/**
 * The Installed apps and their records, saved together: no change is kept without its entries.
 * Giving a name another app of the Project has throws `InstalledAppRefused`.
 */
export abstract class InstalledAppRepository {
  /** In the order added; every Project's without one named. */
  abstract list(projectId?: string): Promise<readonly InstalledApp[]>;

  /** Those of the Project removed, the newest first. */
  abstract removed(projectId: string): Promise<readonly RemovedInstalledApp[]>;

  /** An app still in its Project. */
  abstract get(id: string): Promise<InstalledApp | undefined>;

  /** Whether there is, or was, such an app: a removed one keeps its record. */
  abstract isKnown(id: string): Promise<boolean>;

  abstract add(added: InstalledAppChange): Promise<void>;

  /** Applies `change` to the app held for the transaction; undefined when it isn't there. */
  abstract update(
    id: string,
    change: (app: InstalledApp) => InstalledAppChange,
  ): Promise<InstalledApp | undefined>;

  /** Gives a run that ended the version read after it. */
  abstract setVersionAfter(id: string, runId: string, version: string): Promise<void>;

  /** Whether it was there to remove. Clears its commands, Notes and Texts to hide. */
  abstract remove(id: string, removal: InstalledAppRemoval): Promise<boolean>;

  /** The record newest first, from after the entry named, `limit` entries at most. */
  abstract entries(
    id: string,
    shows: RecordShows,
    after: { readonly at: Date; readonly id: string } | undefined,
    limit: number,
  ): Promise<readonly ListedEntry[]>;

  abstract countEntries(id: string, shows: RecordShows): Promise<number>;

  /** Ends a run's entry once its app is removed; `update` ends one of an app still there. */
  abstract endRunOfRemoved(run: OperationEntry): Promise<void>;

  /** Ends every command with Full access the record still has running, as Not known. */
  abstract endCommandsLeft(endedAt: Date, reason: string): Promise<void>;

  abstract run(id: string, entryId: string): Promise<OperationEntry | undefined>;

  /** The newest run of the operation that ended by itself, its output kept. */
  abstract newestEnded(id: string, operation: LookOperation): Promise<OperationEntry | undefined>;

  /** The newest run of the operation, however it ended. */
  abstract newestAsked(id: string, operation: Operation): Promise<OperationEntry | undefined>;

  /** The newest run of the operation a Shelf tool asked for, however it ended. */
  abstract newestOfTool(
    id: string,
    operation: LookOperation,
    toolId: string,
  ): Promise<OperationEntry | undefined>;

  /** Forgets the entries and the outputs kept long enough (spec §2.18, "How long the record is kept"). */
  abstract forgetOld(before: { readonly looks: Date; readonly outputs: Date }): Promise<void>;
}
