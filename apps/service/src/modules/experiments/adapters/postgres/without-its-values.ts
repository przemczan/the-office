import { rootCauseMessage } from "../../../../platform/database/root-cause-message.js";

/**
 * Runs a query on the final checks, its failure rethrown without the query's values: Drizzle's own
 * message lists them, and it would reach the service log, which Agents may read (spec §2.21, "How
 * it stays hidden").
 */
export async function withoutItsValues<Result>(query: () => PromiseLike<Result>): Promise<Result> {
  try {
    return await query();
  } catch (error) {
    // Without its cause, which holds the values.
    // oxlint-disable-next-line preserve-caught-error
    throw new Error(`A final check couldn't be read or saved: ${rootCauseMessage(error)}`);
  }
}
