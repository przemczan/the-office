import type { AccessGiven } from "../domain/access-given.js";
import type { RecordPlace } from "../domain/tool-create.js";

export interface AccessGivenEntry extends AccessGiven {
  readonly id: string;
}

/**
 * The access given in the tools' records (spec §2.19, "The record"). A tool's change adds each entry
 * itself, in the transaction that gives the access.
 */
export abstract class AccessGivenRepository {
  /** The tool's entries, newest first, from after `after`. */
  abstract newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly AccessGivenEntry[]>;
  abstract deleteBefore(time: Date): Promise<void>;
}
