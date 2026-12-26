import { asc, eq } from "drizzle-orm";
import type { Author } from "../../domain/author.js";
import type { Roadmap, RoadmapItem, RoadmapItemChange } from "../../domain/roadmap.js";
import { roadmapOnShaping } from "../../domain/roadmap-changes.js";
import type { RoadmapChanged } from "../../domain/roadmap-events.js";
import type { WaitRecordRef } from "../../domain/waits-for.js";
import { roadmapItemChanges, roadmapItems, roadmaps } from "./roadmaps.schema.js";
import type { WaitReader } from "./wait-rows.js";
import { authorOf } from "./author-rows.js";
import { canBeRowId, type Transaction } from "./work-rows.js";

type RoadmapRow = typeof roadmaps.$inferSelect;
type RoadmapItemRow = typeof roadmapItems.$inferSelect;
type RoadmapItemChangeRow = typeof roadmapItemChanges.$inferSelect;

/** The Roadmap's row, held until the transaction ends; undefined for no such Roadmap. */
export async function heldRoadmapRow(
  transaction: Transaction,
  id: string,
): Promise<Roadmap | undefined> {
  if (!canBeRowId(id)) return undefined;
  const [row] = await transaction.select().from(roadmaps).where(eq(roadmaps.id, id)).for("update");
  return row && toRoadmap(row);
}

/** The Roadmap's items, in the order they were added. */
export async function itemsOf(reader: WaitReader, roadmapId: string): Promise<RoadmapItem[]> {
  const rows = await reader
    .select()
    .from(roadmapItems)
    .where(eq(roadmapItems.roadmapId, roadmapId))
    .orderBy(asc(roadmapItems.addedAt), asc(roadmapItems.position));
  return rows.map(toRoadmapItem);
}

/** Every item of every Roadmap, in the order they were added. */
export async function everyItem(reader: WaitReader): Promise<RoadmapItem[]> {
  const rows = await reader
    .select()
    .from(roadmapItems)
    .orderBy(asc(roadmapItems.addedAt), asc(roadmapItems.position));
  return rows.map(toRoadmapItem);
}

/** The item of the Idea or Initiative, in whichever Roadmap holds it; undefined for none. */
export async function itemOf(
  reader: WaitReader,
  recordId: string,
): Promise<RoadmapItem | undefined> {
  if (!canBeRowId(recordId)) return undefined;
  const [row] = await reader.select().from(roadmapItems).where(eq(roadmapItems.recordId, recordId));
  return row && toRoadmapItem(row);
}

/** The Roadmap holding the Idea or Initiative, read without holding it; undefined for none. */
export async function holderOf(reader: WaitReader, recordId: string): Promise<Roadmap | undefined> {
  if (!canBeRowId(recordId)) return undefined;
  const [row] = await reader
    .select({ roadmap: roadmaps })
    .from(roadmapItems)
    .innerJoin(roadmaps, eq(roadmaps.id, roadmapItems.roadmapId))
    .where(eq(roadmapItems.recordId, recordId));
  return row && toRoadmap(row.roadmap);
}

/** Adds the item, after every item added before it, and keeps its History line. */
export async function insertItem(
  transaction: Transaction,
  item: RoadmapItem,
  change: RoadmapItemChange,
): Promise<void> {
  await transaction.insert(roadmapItems).values({
    roadmapId: item.roadmapId,
    recordKind: item.record.kind,
    recordId: item.record.id,
    addedAt: item.addedAt,
    addedBy: item.addedBy,
  });
  await keepItemChanges(transaction, [change]);
}

/** Takes the item out and keeps its History line. */
export async function deleteItem(
  transaction: Transaction,
  item: RoadmapItem,
  change: RoadmapItemChange,
): Promise<void> {
  await transaction.delete(roadmapItems).where(eq(roadmapItems.recordId, item.record.id));
  await keepItemChanges(transaction, [change]);
}

/**
 * The Roadmap holding the shaped Idea, if any, in the transaction that saves the shaping, after the
 * Idea's row and the dependencies are held (spec 2.1.7, "Items"): the Initiative takes the Idea's
 * place, keeping when it was added and its place among ties; a Task is never an item, so the Idea
 * leaves. Answers the event to publish once saved; undefined when no Roadmap holds the Idea.
 */
export async function shapeRoadmapItem(
  transaction: Transaction,
  ideaId: string,
  initiative: WaitRecordRef | undefined,
  by: Author,
  at: Date,
): Promise<RoadmapChanged | undefined> {
  // The Idea's row, held by the caller, keeps any Roadmap from adding it meanwhile; a take-out
  // holds the Roadmap's row, so the item is read again once it is held.
  const seen = await itemOf(transaction, ideaId);
  if (!seen) return undefined;
  const roadmap = await heldRoadmapRow(transaction, seen.roadmapId);
  const ideaItem = await itemOf(transaction, ideaId);
  if (!roadmap || !ideaItem || ideaItem.roadmapId !== roadmap.id) return undefined;
  const shaping = roadmapOnShaping(roadmap, ideaItem, { id: ideaId }, initiative, by, at);
  if (shaping.item) {
    await transaction
      .update(roadmapItems)
      .set({ recordKind: shaping.item.record.kind, recordId: shaping.item.record.id })
      .where(eq(roadmapItems.recordId, ideaId));
  } else {
    await transaction.delete(roadmapItems).where(eq(roadmapItems.recordId, ideaId));
  }
  await keepItemChanges(transaction, shaping.changes);
  return shaping.event;
}

/** The History lines of the record's moves in and out of Roadmaps, in the order they were kept. */
export async function itemChangesOf(
  reader: WaitReader,
  recordId: string,
): Promise<RoadmapItemChange[]> {
  if (!canBeRowId(recordId)) return [];
  const rows = await reader
    .select()
    .from(roadmapItemChanges)
    .where(eq(roadmapItemChanges.recordId, recordId))
    .orderBy(asc(roadmapItemChanges.id));
  return rows.map(toItemChange);
}

export function toRoadmapRow(roadmap: Roadmap): typeof roadmaps.$inferInsert {
  return {
    id: roadmap.id,
    name: roadmap.name,
    goal: roadmap.goal,
    projectIds: [...roadmap.projectIds],
    createdAt: roadmap.createdAt,
    createdBy: roadmap.createdBy,
    archivedAt: roadmap.archivedAt ?? null,
    archivedBy: roadmap.archivedBy ?? null,
    restoredAt: roadmap.restoredAt ?? null,
    restoredBy: roadmap.restoredBy ?? null,
  };
}

export function toRoadmap(row: RoadmapRow): Roadmap {
  return {
    id: row.id,
    name: row.name,
    goal: row.goal,
    projectIds: row.projectIds,
    createdAt: row.createdAt,
    createdBy: authorOf(row.createdBy),
    archivedAt: row.archivedAt ?? undefined,
    archivedBy: row.archivedBy ? authorOf(row.archivedBy) : undefined,
    restoredAt: row.restoredAt ?? undefined,
    restoredBy: row.restoredBy ? authorOf(row.restoredBy) : undefined,
  };
}

async function keepItemChanges(
  transaction: Transaction,
  changes: readonly RoadmapItemChange[],
): Promise<void> {
  if (changes.length === 0) return;
  await transaction.insert(roadmapItemChanges).values(
    changes.map((change) => ({
      recordKind: change.record.kind,
      recordId: change.record.id,
      change: change.change,
      roadmapId: change.roadmapId,
      roadmapName: change.roadmapName,
      changedAt: change.at,
      changedBy: change.by,
    })),
  );
}

function toRoadmapItem(row: RoadmapItemRow): RoadmapItem {
  return {
    roadmapId: row.roadmapId,
    record: { kind: row.recordKind, id: row.recordId },
    addedAt: row.addedAt,
    addedBy: authorOf(row.addedBy),
  };
}

function toItemChange(row: RoadmapItemChangeRow): RoadmapItemChange {
  return {
    record: { kind: row.recordKind, id: row.recordId },
    change: row.change,
    roadmapId: row.roadmapId,
    roadmapName: row.roadmapName,
    at: row.changedAt,
    by: authorOf(row.changedBy),
  };
}
