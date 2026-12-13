import { Inject, Injectable } from "@nestjs/common";
import { asc, desc, eq } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { forgettingReads, readKey, readOnce } from "../../../../platform/database/read-scope.js";
import { retriedTransaction } from "../../../../platform/database/retried-transaction.js";
import type { DomainEvent } from "../../../../platform/events/domain-event.js";
import type { Attachment } from "../../domain/attachment.js";
import type { Idea } from "../../domain/idea.js";
import type { IdeaChange } from "../../domain/idea-changes.js";
import { IdeaNotFound } from "../../domain/idea-not-found.js";
import {
  IdeaRepository,
  type IdeaShapedIntoInitiative,
  type IdeaUpdate,
  type ShapedIdea,
} from "../../ports/idea-repository.js";
import type { PlacedIdea, PlacementHeld } from "../../domain/idea-placed.js";
import type { HeldRoadmap } from "../../domain/roadmap.js";
import type { RoadmapChanged } from "../../domain/roadmap-events.js";
import type { WaitsChangedOnShaping } from "../../domain/wait-events.js";
import { waitsOnShapingIntoInitiative, waitsOnShapingIntoTask } from "../../domain/waits-for.js";
import { moveIdeaLinksIn } from "./postgres-files-space-link-repository.js";
import { heldRoadmapRow, insertItem, itemsOf, shapeRoadmapItem } from "./roadmap-rows.js";
import { insertWait, shapeWaits, waitsHeld } from "./wait-rows.js";
import { attachments, ideas, initiatives } from "./work.schema.js";
import {
  keepIdeaMentions,
  keepNewIdeaMentions,
  keepNewInitiativeMentions,
} from "./work-text-mentions.js";
import {
  canBeRowId,
  holdDependencies,
  holdManualOrder,
  insertTask,
  keepEdits,
  ownerColumns,
  takenOrders,
  toAttachment,
  toIdea,
  toIdeaRow,
  toInitiativeRow,
  type Transaction,
} from "./work-rows.js";

@Injectable()
export class PostgresIdeaRepository extends IdeaRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async add(idea: Idea): Promise<void> {
    await forgettingReads(() =>
      this.database.transaction(async (transaction) => {
        await transaction.insert(ideas).values(toIdeaRow(idea));
        await keepNewIdeaMentions(transaction, idea);
      }),
    );
  }

  /**
   * The dependencies held first, then the Roadmap's row, as shaping holds them after the Idea's;
   * every wait and Task read in that hold, so the waits' cycle check and the write are one step.
   */
  capturePlaced(
    roadmapId: string | undefined,
    capture: (held: PlacementHeld) => PlacedIdea,
  ): Promise<PlacedIdea> {
    return forgettingReads(() =>
      retriedTransaction(this.database, async (transaction) => {
        await holdDependencies(transaction);
        const roadmap =
          roadmapId === undefined ? undefined : await heldRoadmap(transaction, roadmapId);
        const placed = capture({ roadmap, waits: await waitsHeld(transaction) });
        const { idea } = placed.captured;
        await transaction.insert(ideas).values(toIdeaRow(idea));
        await keepNewIdeaMentions(transaction, idea);
        if (placed.roadmapItem) {
          await insertItem(transaction, placed.roadmapItem.item, placed.roadmapItem.change);
        }
        for (const { wait, change } of placed.waits) await insertWait(transaction, wait, change);
        return placed;
      }),
    );
  }

  find(id: string): Promise<Idea | undefined> {
    return readOnce(readKey("ideas.find", id), async () => {
      if (!canBeRowId(id)) return undefined;
      const [row] = await this.database.select().from(ideas).where(eq(ideas.id, id));
      return row && toIdea(row);
    });
  }

  async list(): Promise<readonly Idea[]> {
    const rows = await this.database
      .select()
      .from(ideas)
      .orderBy(desc(ideas.capturedAt), asc(ideas.id));
    return rows.map(toIdea);
  }

  async update<Event extends DomainEvent>(
    id: string,
    change: (idea: Idea) => IdeaChange<Event> | undefined,
  ): Promise<IdeaUpdate<Event>> {
    return forgettingReads(() =>
      this.database.transaction(async (transaction) => {
        const idea = await heldIdea(transaction, id);
        const changed = change(idea);
        if (!changed) return { idea, event: undefined };
        await transaction.update(ideas).set(toIdeaRow(changed.idea)).where(eq(ideas.id, id));
        await keepEdits(transaction, { kind: "idea", id }, changed.edits);
        await keepIdeaMentions(transaction, idea, changed);
        return changed;
      }),
    );
  }

  async shape(
    id: string,
    shape: (
      idea: Idea,
      attachments: readonly Attachment[],
      takenOrders: readonly string[],
    ) => ShapedIdea,
  ): Promise<ShapedIdea> {
    return forgettingReads(() =>
      this.database.transaction(async (transaction) => {
        await holdManualOrder(transaction);
        const idea = await heldIdea(transaction, id);
        const shaped = shape(
          idea,
          await attachmentsOf(transaction, id),
          await takenOrders(transaction),
        );
        await insertTask(transaction, shaped.taskCreated);
        return withShapingEvents(shaped, await saveShapedIdea(transaction, shaped));
      }),
    );
  }

  async shapeIntoInitiative(
    id: string,
    shape: (idea: Idea, attachments: readonly Attachment[]) => IdeaShapedIntoInitiative,
  ): Promise<IdeaShapedIntoInitiative> {
    return forgettingReads(() =>
      this.database.transaction(async (transaction) => {
        const idea = await heldIdea(transaction, id);
        const shaped = shape(idea, await attachmentsOf(transaction, id));
        await transaction
          .insert(initiatives)
          .values(toInitiativeRow(shaped.initiativeCreated.initiative));
        await keepNewInitiativeMentions(transaction, shaped.initiativeCreated.initiative);
        return withShapingEvents(shaped, await saveShapedIdea(transaction, shaped));
      }),
    );
  }
}

/** What shaping changed beside the Idea, each event to publish once saved. */
interface ShapingEvents {
  readonly waitsChanged: WaitsChangedOnShaping | undefined;
  readonly roadmapChanged: RoadmapChanged | undefined;
}

/**
 * The shaped Idea, its Attachments and Files space links with what it became as their owner, its
 * waits and the waits on it moved to the Initiative or removed for a Task (spec 2.1.4, "Waits
 * carried over on shaping"), and its place in a Roadmap taken by the Initiative or left for a Task
 * (spec 2.1.7, "Items"), written by whoever made the Task or the Initiative. Holds the Idea's row,
 * then the dependencies, then the Roadmap's row. Answers the events to publish once saved.
 */
async function saveShapedIdea(
  transaction: Transaction,
  shaped: ShapedIdea | IdeaShapedIntoInitiative,
): Promise<ShapingEvents> {
  const { idea } = shaped.ideaShaped;
  await transaction.update(ideas).set(toIdeaRow(idea)).where(eq(ideas.id, idea.id));
  for (const { attachment } of shaped.moves) {
    await transaction
      .update(attachments)
      .set(ownerColumns(attachment.owner))
      .where(eq(attachments.id, attachment.id));
  }
  await moveIdeaLinksIn(
    transaction,
    idea.id,
    "taskCreated" in shaped
      ? { kind: "task", taskId: shaped.taskCreated.task.id }
      : { kind: "initiative", initiativeId: shaped.initiativeCreated.initiative.id },
  );
  const at = shaped.ideaShaped.event.occurredAt;
  const named = { id: idea.id, name: idea.title };
  if ("taskCreated" in shaped) {
    const by = shaped.taskCreated.task.createdBy;
    const waitsChanged = await shapeWaits(
      transaction,
      idea.id,
      (touching, records) => waitsOnShapingIntoTask(named, touching, records, by, at),
      at,
    );
    const roadmapChanged = await shapeRoadmapItem(transaction, idea.id, undefined, by, at);
    return { waitsChanged, roadmapChanged };
  }
  const { initiative } = shaped.initiativeCreated;
  const waitsChanged = await shapeWaits(
    transaction,
    idea.id,
    (touching) =>
      waitsOnShapingIntoInitiative(
        named,
        { id: initiative.id, name: initiative.name },
        touching,
        initiative.createdBy,
        at,
      ),
    at,
  );
  const roadmapChanged = await shapeRoadmapItem(
    transaction,
    idea.id,
    { kind: "initiative", id: initiative.id },
    initiative.createdBy,
    at,
  );
  return { waitsChanged, roadmapChanged };
}

function withShapingEvents<Shaped extends ShapedIdea | IdeaShapedIntoInitiative>(
  shaped: Shaped,
  { waitsChanged, roadmapChanged }: ShapingEvents,
): Shaped {
  return {
    ...shaped,
    ...(waitsChanged && { waitsChanged }),
    ...(roadmapChanged && { roadmapChanged }),
  };
}

async function heldIdea(transaction: Transaction, id: string): Promise<Idea> {
  if (!canBeRowId(id)) throw new IdeaNotFound(id);
  const [row] = await transaction.select().from(ideas).where(eq(ideas.id, id)).for("update");
  if (!row) throw new IdeaNotFound(id);
  return toIdea(row);
}

/** The Roadmap's row held, with its items; undefined for no such Roadmap. */
async function heldRoadmap(
  transaction: Transaction,
  roadmapId: string,
): Promise<HeldRoadmap | undefined> {
  const roadmap = await heldRoadmapRow(transaction, roadmapId);
  return roadmap && { roadmap, items: await itemsOf(transaction, roadmapId) };
}

async function attachmentsOf(transaction: Transaction, ideaId: string): Promise<Attachment[]> {
  const rows = await transaction
    .select()
    .from(attachments)
    .where(eq(attachments.ideaId, ideaId))
    .for("update");
  return rows.map(toAttachment);
}
