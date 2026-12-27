import type { RecordPlace } from "../domain/tool-create.js";
import type { SecretUse, SecretUseEntry } from "../domain/tool-secret.js";

/** What open tools sent with their secrets, in the tools' records (spec §2.19, "The record"). */
export abstract class SecretUsesRepository {
  /**
   * Counts the use on the user's last entry of that secret, site and version after `joinedSince`,
   * or adds one. Whether it is a new one.
   */
  abstract count(use: SecretUse, joinedSince: Date): Promise<boolean>;
  /** The tool's entries, newest first, from after `after`. */
  abstract newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly SecretUseEntry[]>;
  abstract deleteBefore(time: Date): Promise<void>;
}
