import { and, eq, inArray } from "drizzle-orm";
import { rootCauseMessage } from "../../../../platform/database/root-cause-message.js";
import type { SecretsChange, SecretToKeep } from "../../domain/tool-secret.js";
import { shelfToolSecrets } from "./shelf-tools.schema.js";
import type { Transaction } from "./stored-data.js";

export async function applySecretsChange(
  transaction: Transaction,
  toolId: string,
  { deleted, kept }: SecretsChange,
): Promise<void> {
  if (deleted.length > 0) {
    await transaction
      .delete(shelfToolSecrets)
      .where(and(eq(shelfToolSecrets.toolId, toolId), inArray(shelfToolSecrets.name, deleted)));
  }
  if (kept) await keepSecret(transaction, toolId, kept);
}

/** A failed query's own error holds its parameters, the value among them, and would be logged. */
async function keepSecret(
  transaction: Transaction,
  toolId: string,
  { name, ...secret }: SecretToKeep,
): Promise<void> {
  try {
    await transaction
      .insert(shelfToolSecrets)
      .values({ toolId, name, ...secret })
      .onConflictDoUpdate({
        target: [shelfToolSecrets.toolId, shelfToolSecrets.name],
        set: secret,
      });
  } catch (error) {
    // oxlint-disable-next-line preserve-caught-error -- its cause would carry the value along.
    throw new Error(`The secret couldn't be saved: ${rootCauseMessage(error)}`);
  }
}
