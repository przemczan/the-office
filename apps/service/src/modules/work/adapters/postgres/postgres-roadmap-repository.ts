import { Inject, Injectable } from "@nestjs/common";
import { asc, desc, eq } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { forgettingReads } from "../../../../platform/database/read-scope.js";
import { retriedTransaction } from "../../../../platform/database/retried-transaction.js";
import type { Author } from "../../domain/author.js";
import {
  RoadmapNotFound,
  RoadmapRefused,
  type HeldRoadmap,
  type Roadmap,
  type RoadmapItem,
  type RoadmapItemChange,
} from "../../domain/roadmap.js";
import {
  addToRoadmap,
  NOT_A_ROADMAP_ITEM,
  takeOutOfRoadmap,
  type RoadmapChange,
} from "../../domain/roadmap-changes.js";
import {
  RoadmapRepository,
  type RoadmapItemMoved,
  type RoadmapUpdate,
} from "../../ports/roadmap-repository.js";
import {
  deleteItem,
  everyItem,
  heldRoadmapRow,
  holderOf,
  insertItem,
  itemChangesOf,
  itemOf,
  itemsOf,
  toRoadmap,
  toRoadmapRow,
} from "./roadmap-rows.js";
import { roadmaps } from "./roadmaps.schema.js";
import { waitRecords } from "./wait-rows.js";
import { ideas, initiatives } from "./work.schema.js";
import { canBeRowId, type Transaction } from "./work-rows.js";

const UNIQUE_VIOLATION = "23505";

@Injectable()
export class PostgresRoadmapRepository extends RoadmapRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async add(roadmap: Roadmap): Promise<void> {
    await forgettingReads(() => this.database.insert(roadmaps).values(toRoadmapRow(roadmap)));
  }

  async find(id: string): Promise<HeldRoadmap | undefined> {
    if (!canBeRowId(id)) return undefined;
    const [row] = await this.database.select().from(roadmaps).where(eq(roadmaps.id, id));
    if (!row) return undefined;
    return { roadmap: toRoadmap(row), items: await itemsOf(this.database, id) };
  }

  async list(): Promise<readonly HeldRoadmap[]> {
    const rows = await this.database
      .select()
      .from(roadmaps)
      .orderBy(desc(roadmaps.createdAt), asc(roadmaps.id));
    const itemsByRoadmap = new Map<string, RoadmapItem[]>();
    for (const item of await everyItem(this.database)) {
      itemsByRoadmap.set(item.roadmapId, [...(itemsByRoadmap.get(item.roadmapId) ?? []), item]);
    }
    return rows.map((row) => ({
      roadmap: toRoadmap(row),
      items: itemsByRoadmap.get(row.id) ?? [],
    }));
  }

  update(
    id: string,
    change: (held: HeldRoadmap) => RoadmapChange | undefined,
  ): Promise<RoadmapUpdate> {
    return forgettingReads(() =>
      retriedTransaction(this.database, async (transaction) => {
        const held = await heldRoadmap(transaction, id);
        const changed = change(held);
        if (!changed) return { held, event: undefined };
        await transaction
          .update(roadmaps)
          .set(toRoadmapRow(changed.roadmap))
          .where(eq(roadmaps.id, id));
        return { held: { ...held, roadmap: changed.roadmap }, event: changed.event };
      }),
    );
  }

  /**
   * The record's row is held first (shared), as shaping holds it before the Roadmap's, so an Idea
   * isn't shaped while it is being added; the Roadmap's row after. Two adds of one record racing
   * past each other meet the unique index, and the one that lost runs again to name the holder.
   */
  async addItem(
    roadmapId: string,
    recordId: string,
    by: Author,
    at: Date,
  ): Promise<RoadmapItemMoved> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await forgettingReads(() =>
          retriedTransaction(this.database, (transaction) =>
            this.addHeld(transaction, roadmapId, recordId, by, at),
          ),
        );
      } catch (error) {
        if (attempt >= 2 || !isUniqueViolation(error)) throw error;
      }
    }
  }

  takeOut(recordId: string, by: Author, at: Date): Promise<RoadmapItemMoved> {
    return forgettingReads(() =>
      retriedTransaction(this.database, async (transaction) => {
        const record = (await waitRecords(transaction, [recordId])).get(recordId);
        const seen = await itemOf(transaction, recordId);
        if (!record) throw new RoadmapRefused([NOT_A_ROADMAP_ITEM]);
        if (!seen) throw new RoadmapRefused([`${record.name} isn't in a Roadmap.`]);
        // The Roadmap held, its items read again: shaping may have replaced the item meanwhile.
        const held = await heldRoadmap(transaction, seen.roadmapId);
        if (!held.items.some((item) => item.record.id === recordId)) {
          throw new RoadmapRefused([`${record.name} isn't in a Roadmap.`]);
        }
        const moved = takeOutOfRoadmap(held, record, by, at);
        await deleteItem(transaction, moved.item, moved.change);
        return {
          ...moved,
          held: {
            ...held,
            items: held.items.filter((item) => item.record.id !== recordId),
          },
        };
      }),
    );
  }

  holderOf(recordId: string): Promise<Roadmap | undefined> {
    return holderOf(this.database, recordId);
  }

  changesOf(recordId: string): Promise<readonly RoadmapItemChange[]> {
    return itemChangesOf(this.database, recordId);
  }

  private async addHeld(
    transaction: Transaction,
    roadmapId: string,
    recordId: string,
    by: Author,
    at: Date,
  ): Promise<RoadmapItemMoved> {
    await holdRecordRow(transaction, recordId);
    const held = await heldRoadmap(transaction, roadmapId);
    const record = (await waitRecords(transaction, [recordId])).get(recordId);
    const shapedInto = record?.shapedInto;
    const shapedIntoInitiative =
      shapedInto?.kind === "initiative"
        ? (await waitRecords(transaction, [shapedInto.id])).get(shapedInto.id)
        : undefined;
    const holder = record ? await holderOf(transaction, record.id) : undefined;
    const moved = addToRoadmap(held, record, holder, shapedIntoInitiative, by, at);
    await insertItem(transaction, moved.item, moved.change);
    return { ...moved, held: { ...held, items: [...held.items, moved.item] } };
  }
}

/** The Roadmap's row held, with its items; throws RoadmapNotFound for no such Roadmap. */
async function heldRoadmap(transaction: Transaction, id: string): Promise<HeldRoadmap> {
  const roadmap = await heldRoadmapRow(transaction, id);
  if (!roadmap) throw new RoadmapNotFound(id);
  return { roadmap, items: await itemsOf(transaction, id) };
}

/** Holds the Idea's or the Initiative's row, shared, so it isn't shaped while it is added. */
async function holdRecordRow(transaction: Transaction, recordId: string): Promise<void> {
  if (!canBeRowId(recordId)) return;
  const [idea] = await transaction
    .select({ id: ideas.id })
    .from(ideas)
    .where(eq(ideas.id, recordId))
    .for("share");
  if (idea) return;
  await transaction
    .select({ id: initiatives.id })
    .from(initiatives)
    .where(eq(initiatives.id, recordId))
    .for("share");
}

function isUniqueViolation(error: unknown): boolean {
  for (let cause: unknown = error; cause instanceof Error; cause = cause.cause) {
    if ((cause as Error & { readonly code?: unknown }).code === UNIQUE_VIOLATION) return true;
  }
  return false;
}
