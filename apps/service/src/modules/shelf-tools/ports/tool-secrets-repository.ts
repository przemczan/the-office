import type { RequestSecret, SetSecret } from "../domain/tool-secret.js";

/**
 * The secrets users typed for tools (spec §2.19.1, "Secrets"). `ShelfToolRepository` sets and
 * deletes them, as the tool's versions rule which are kept.
 */
export abstract class ToolSecretsRepository {
  /** Those set for the tool, without their values. */
  abstract set(toolId: string): Promise<readonly SetSecret[]>;
  /** Those set with their values, for a request on its way alone. */
  abstract forRequest(toolId: string): Promise<readonly RequestSecret[]>;
}
