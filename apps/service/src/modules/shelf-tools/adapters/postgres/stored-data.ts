import { randomUUID } from "node:crypto";
import { and, count, desc, eq, inArray, sql, sum, type SQL } from "drizzle-orm";
import type { Database } from "../../../../platform/database/database.js";
import {
  KEPT_COPIES,
  type CopyBefore,
  type DataChange,
  type DataSize,
  type SavedData,
} from "../../domain/saved-data.js";
import {
  shelfToolCopyValues,
  shelfToolDataCopies,
  shelfTools,
  shelfToolValues,
} from "./shelf-tools.schema.js";

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type ToolRow = typeof shelfTools.$inferSelect;

/** Counts the saved data's changes: one more than the tool's row has. */
export const NEXT_REVISION: SQL<number> = sql`${shelfTools.dataRevision} + 1`;

export async function sizeOf(database: Database | Transaction, toolId: string): Promise<DataSize> {
  const [size] = await database
    .select({
      values: count(),
      bytes: sql`coalesce(${sum(shelfToolValues.bytes)}, 0)`.mapWith(Number),
    })
    .from(shelfToolValues)
    .where(eq(shelfToolValues.toolId, toolId));
  return size ?? { values: 0, bytes: 0 };
}

export async function savedDataOf(
  database: Database | Transaction,
  row: ToolRow,
): Promise<SavedData> {
  const size = await sizeOf(database, row.id);
  const copies = await database
    .select({
      id: shelfToolDataCopies.id,
      before: shelfToolDataCopies.before,
      takenAt: shelfToolDataCopies.takenAt,
      dataFormat: shelfToolDataCopies.dataFormat,
      values: count(),
      bytes: sum(shelfToolCopyValues.bytes).mapWith(Number),
    })
    .from(shelfToolDataCopies)
    .innerJoin(shelfToolCopyValues, eq(shelfToolCopyValues.copyId, shelfToolDataCopies.id))
    .where(eq(shelfToolDataCopies.toolId, row.id))
    .groupBy(shelfToolDataCopies.id)
    .orderBy(desc(shelfToolDataCopies.takenAt), desc(shelfToolDataCopies.id));
  return { ...size, dataFormat: row.dataFormat, changedAt: row.dataChangedAt, copies };
}

/** Does `change` to the data of a tool whose row the transaction holds. */
export async function applyDataChange(
  transaction: Transaction,
  toolId: string,
  { copyBefore, values, dataFormat, at }: DataChange,
): Promise<void> {
  if (copyBefore) await takeCopy(transaction, toolId, copyBefore, at);
  const [counted] = await transaction
    .update(shelfTools)
    .set({
      dataFormat,
      dataRevision: NEXT_REVISION,
      ...(values !== "stay" && { dataChangedAt: at }),
    })
    .where(eq(shelfTools.id, toolId))
    .returning({ revision: shelfTools.dataRevision });
  if (values !== "stay") {
    await transaction.delete(shelfToolValues).where(eq(shelfToolValues.toolId, toolId));
    if (values !== "go") {
      await transaction.execute(sql`
        insert into ${shelfToolValues} (tool_id, name, json, bytes, revision)
        select ${toolId}::uuid, name, json, bytes, ${counted!.revision}::integer
        from ${shelfToolCopyValues} where copy_id = ${values.fromCopy}::uuid`);
    }
  }
  // Last, as the copy brought back may be the oldest one.
  await dropCopiesPastKept(transaction, toolId);
}

/** Keeps a copy of the values; data with none leaves no copy. */
async function takeCopy(
  transaction: Transaction,
  toolId: string,
  before: CopyBefore,
  at: Date,
): Promise<void> {
  if ((await sizeOf(transaction, toolId)).values === 0) return;
  const id = randomUUID();
  const [tool] = await transaction
    .select({ dataFormat: shelfTools.dataFormat })
    .from(shelfTools)
    .where(eq(shelfTools.id, toolId));
  await transaction
    .insert(shelfToolDataCopies)
    .values({ id, toolId, before, takenAt: at, dataFormat: tool!.dataFormat });
  await transaction.execute(sql`
    insert into ${shelfToolCopyValues} (copy_id, name, json, bytes)
    select ${id}::uuid, name, json, bytes from ${shelfToolValues} where tool_id = ${toolId}::uuid`);
}

async function dropCopiesPastKept(transaction: Transaction, toolId: string): Promise<void> {
  const past = transaction
    .select({ id: shelfToolDataCopies.id })
    .from(shelfToolDataCopies)
    .where(eq(shelfToolDataCopies.toolId, toolId))
    .orderBy(desc(shelfToolDataCopies.takenAt), desc(shelfToolDataCopies.id))
    .offset(KEPT_COPIES);
  await transaction
    .delete(shelfToolDataCopies)
    .where(and(eq(shelfToolDataCopies.toolId, toolId), inArray(shelfToolDataCopies.id, past)));
}
