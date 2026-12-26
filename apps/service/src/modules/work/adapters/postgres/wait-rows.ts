import { and, asc, eq, isNotNull, or } from "drizzle-orm";
import type { Task } from "../../domain/task.js";
import type { DependencyChanges } from "../../domain/task-dependencies.js";
import { TaskRefused } from "../../domain/task-refused.js";
import { WaitsChangedOnShaping } from "../../domain/wait-events.js";
import {
  dependencyCycleProblems,
  holds,
  type RecordWait,
  type WaitChange,
  type WaitRecord,
  type WaitsHeld,
  type WaitsOnShaping,
} from "../../domain/waits-for.js";
import { waitChanges, waits } from "./waits.schema.js";
import { ideas, initiatives, tasks } from "./work.schema.js";
import { authorOf } from "./author-rows.js";
import {
  canBeRowId,
  changeEveryDependencyHeld,
  holdDependencies,
  isAnyUuid,
  taskStateOf,
  type Transaction,
} from "./work-rows.js";

/** What reads waits: a transaction, or the database itself, whose `select` is the same. */
export type WaitReader = Pick<Transaction, "select" | "selectDistinct">;

type WaitRow = typeof waits.$inferSelect;
type WaitChangeRow = typeof waitChanges.$inferSelect;

/** Every wait, in the order they were added. */
export async function everyWait(reader: WaitReader): Promise<RecordWait[]> {
  const rows = await reader
    .select()
    .from(waits)
    .orderBy(asc(waits.addedAt), asc(waits.waitingId), asc(waits.waitsForId));
  return rows.map(toRecordWait);
}

/** The waits `recordId` has or is waited for by, in the order they were added. */
export async function waitsTouching(reader: WaitReader, recordId: string): Promise<RecordWait[]> {
  const rows = await reader
    .select()
    .from(waits)
    .where(or(eq(waits.waitingId, recordId), eq(waits.waitsForId, recordId)))
    .orderBy(asc(waits.addedAt), asc(waits.waitingId), asc(waits.waitsForId));
  return rows.map(toRecordWait);
}

/**
 * The Ideas and Initiatives as waits read them, by id: every one, or only those of `ids`. An
 * Initiative's Projects are its Tasks'.
 */
export async function waitRecords(
  reader: WaitReader,
  ids?: readonly string[],
): Promise<Map<string, WaitRecord>> {
  const wanted = ids?.filter(canBeRowId);
  if (wanted !== undefined && wanted.length === 0) return new Map();
  // One after another: a transaction's queries share its one connection.
  const ideaRows = await reader
    .select({
      id: ideas.id,
      title: ideas.title,
      state: ideas.state,
      projectId: ideas.projectId,
      taskId: ideas.taskId,
      initiativeId: ideas.initiativeId,
      droppedAt: ideas.droppedAt,
    })
    .from(ideas)
    .where(wanted && isAnyUuid(ideas.id, wanted));
  const initiativeRows = await reader
    .select({
      id: initiatives.id,
      name: initiatives.name,
      state: initiatives.state,
      archivedAt: initiatives.archivedAt,
      endedAt: initiatives.endedAt,
    })
    .from(initiatives)
    .where(wanted && isAnyUuid(initiatives.id, wanted));
  const projectRows = await reader
    .selectDistinct({ initiativeId: tasks.initiativeId, projectId: tasks.projectId })
    .from(tasks)
    .where(and(isNotNull(tasks.initiativeId), wanted && isAnyUuid(tasks.initiativeId, wanted)))
    .orderBy(asc(tasks.projectId));
  const projectsOf = new Map<string, string[]>();
  for (const { initiativeId, projectId } of projectRows) {
    if (initiativeId === null) continue;
    projectsOf.set(initiativeId, [...(projectsOf.get(initiativeId) ?? []), projectId]);
  }
  const records = new Map<string, WaitRecord>();
  for (const row of ideaRows) {
    const shapedInto =
      row.state !== "shaped"
        ? undefined
        : row.initiativeId !== null
          ? { kind: "initiative" as const, id: row.initiativeId }
          : row.taskId !== null
            ? { kind: "task" as const, id: row.taskId }
            : undefined;
    records.set(row.id, {
      kind: "idea",
      id: row.id,
      name: row.title,
      state: row.state,
      archived: false,
      projectIds: row.projectId === null ? [] : [row.projectId],
      ...(shapedInto && { shapedInto }),
      ...(row.state === "dropped" && row.droppedAt !== null && { endedAt: row.droppedAt }),
    });
  }
  for (const row of initiativeRows) {
    records.set(row.id, {
      kind: "initiative",
      id: row.id,
      name: row.name,
      state: row.state,
      archived: row.archivedAt !== null,
      projectIds: projectsOf.get(row.id) ?? [],
      ...(!holds({ kind: "initiative", state: row.state }) &&
        row.endedAt !== null && { endedAt: row.endedAt }),
    });
  }
  return records;
}

/** Every Task as the cycle check reads it: its Initiative, its dependencies and its state. */
async function everyTaskForWaits(transaction: Transaction): Promise<WaitsHeld["tasks"]> {
  const rows = await transaction
    .select({
      id: tasks.id,
      initiativeId: tasks.initiativeId,
      blockedBy: tasks.blockedBy,
      state: tasks.state,
      parkedAt: tasks.parkedAt,
    })
    .from(tasks);
  return rows.map((row) => ({
    id: row.id,
    initiativeId: row.initiativeId ?? undefined,
    blockedBy: row.blockedBy,
    state: taskStateOf(row),
  }));
}

/**
 * What a change of a wait reads, in the transaction that holds the dependencies (`holdDependencies`,
 * taken by the caller first): every Idea and Initiative, every wait and every Task.
 */
export async function waitsHeld(transaction: Transaction): Promise<WaitsHeld> {
  const records = await waitRecords(transaction);
  const held = await everyWait(transaction);
  return { records, waits: held, tasks: await everyTaskForWaits(transaction) };
}

/**
 * Refuses Tasks' dependencies, as `after` would save them, that would close a cycle with the waits
 * between Initiatives (spec 2.1.4, "Waits for"), read in the dependencies' hold the caller took. A
 * cycle the Tasks as they are (`before`) already closed, from before waits were kept, isn't the
 * change's, so it refuses nothing then. The records are read only to name a cycle found.
 */
export async function refuseCyclesAcrossInitiatives(
  transaction: Transaction,
  before: readonly Task[],
  after: readonly Task[],
): Promise<void> {
  const held = await everyWait(transaction);
  const none = new Map<string, WaitRecord>();
  if (dependencyCycleProblems({ records: none, waits: held, tasks: after }).length === 0) return;
  if (dependencyCycleProblems({ records: none, waits: held, tasks: before }).length > 0) return;
  const records = await waitRecords(transaction);
  throw new TaskRefused(dependencyCycleProblems({ records, waits: held, tasks: after }));
}

/**
 * `changeEveryDependencyHeld`, refusing an added dependency that would close a cycle with the waits
 * between Initiatives (`refuseCyclesAcrossInitiatives`), checked on the Tasks as saved.
 */
export async function changeEveryDependencyCheckingWaits(
  transaction: Transaction,
  id: string,
  change: (task: Task, tasks: readonly Task[]) => DependencyChanges,
): Promise<DependencyChanges> {
  let before: readonly Task[] = [];
  const saved = await changeEveryDependencyHeld(transaction, id, (task, everyTask) => {
    before = everyTask;
    return change(task, everyTask);
  });
  if (saved.changed.length > 0) {
    await refuseCyclesAcrossInitiatives(
      transaction,
      before,
      tasksAsSaved(
        before,
        saved.changed.map((each) => each.task),
      ),
    );
  }
  return saved;
}

/** `everyTask` with each of `changed` in place of the Task of its id, a new one added. */
export function tasksAsSaved(everyTask: readonly Task[], changed: readonly Task[]): Task[] {
  const byId = new Map(everyTask.map((task) => [task.id, task]));
  for (const task of changed) byId.set(task.id, task);
  return [...byId.values()];
}

/** Adds the wait and its History line. */
export async function insertWait(
  transaction: Transaction,
  wait: RecordWait,
  change: WaitChange,
): Promise<void> {
  await transaction.insert(waits).values(toWaitRow(wait));
  await keepWaitChanges(transaction, [change]);
}

/** Removes the wait and keeps its History line. */
export async function deleteWait(
  transaction: Transaction,
  wait: RecordWait,
  change: WaitChange,
): Promise<void> {
  await deleteWaits(transaction, [wait]);
  await keepWaitChanges(transaction, [change]);
}

/**
 * Moves or removes the shaped Idea's waits (`waitsOnShapingIntoInitiative`, `waitsOnShapingIntoTask`)
 * in the transaction that saves it, holding the dependencies after the Idea's row: `decide` is
 * given the waits touching the Idea and the records they name. Answers the event to publish once
 * saved; undefined when the Idea had no wait and none waited for it.
 */
export async function shapeWaits(
  transaction: Transaction,
  ideaId: string,
  decide: (
    touching: readonly RecordWait[],
    records: ReadonlyMap<string, WaitRecord>,
  ) => WaitsOnShaping,
  at: Date,
): Promise<WaitsChangedOnShaping | undefined> {
  await holdDependencies(transaction);
  const touching = await waitsTouching(transaction, ideaId);
  if (touching.length === 0) return undefined;
  const records = await waitRecords(transaction, [
    ...new Set(touching.flatMap(({ waiting, waitsFor }) => [waiting.id, waitsFor.id])),
  ]);
  const shaping = decide(touching, records);
  await deleteWaits(transaction, shaping.removed);
  if (shaping.added.length > 0) {
    await transaction.insert(waits).values(shaping.added.map(toWaitRow)).onConflictDoNothing();
  }
  await keepWaitChanges(transaction, shaping.changes);
  const recordIds = new Set([
    ideaId,
    ...[...shaping.removed, ...shaping.added].flatMap(({ waiting, waitsFor }) => [
      waiting.id,
      waitsFor.id,
    ]),
  ]);
  return new WaitsChangedOnShaping(ideaId, [...recordIds], at);
}

/**
 * The waits of each of `initiativeIds` whose record waited for still holds it back, in the order
 * they were added (spec 2.1.5, "A waiting Initiative's Tasks are held"); an Initiative held by none
 * is left out.
 */
export async function holdingWaitsOf(
  reader: WaitReader,
  initiativeIds: readonly string[],
): Promise<Map<string, WaitRecord[]>> {
  const ids = initiativeIds.filter(canBeRowId);
  if (ids.length === 0) return new Map();
  const rows = await reader
    .select()
    .from(waits)
    .where(isAnyUuid(waits.waitingId, ids))
    .orderBy(asc(waits.addedAt), asc(waits.waitingId), asc(waits.waitsForId));
  if (rows.length === 0) return new Map();
  const records = await waitRecords(reader, [...new Set(rows.map((row) => row.waitsForId))]);
  const holding = new Map<string, WaitRecord[]>();
  for (const row of rows) {
    const record = records.get(row.waitsForId);
    if (!record || !holds(record)) continue;
    holding.set(row.waitingId, [...(holding.get(row.waitingId) ?? []), record]);
  }
  return holding;
}

/** The History lines of the record's waits, in the order they were kept. */
export async function waitChangesOf(reader: WaitReader, recordId: string): Promise<WaitChange[]> {
  if (!canBeRowId(recordId)) return [];
  const rows = await reader
    .select()
    .from(waitChanges)
    .where(eq(waitChanges.recordId, recordId))
    .orderBy(asc(waitChanges.id));
  return rows.map(toWaitChange);
}

async function deleteWaits(
  transaction: Transaction,
  removed: readonly RecordWait[],
): Promise<void> {
  if (removed.length === 0) return;
  await transaction
    .delete(waits)
    .where(
      or(
        ...removed.map(({ waiting, waitsFor }) =>
          and(eq(waits.waitingId, waiting.id), eq(waits.waitsForId, waitsFor.id)),
        ),
      ),
    );
}

async function keepWaitChanges(
  transaction: Transaction,
  changes: readonly WaitChange[],
): Promise<void> {
  if (changes.length === 0) return;
  await transaction.insert(waitChanges).values(
    changes.map((change) => ({
      recordKind: change.record.kind,
      recordId: change.record.id,
      change: change.change,
      name: change.name,
      ideaTitle: change.ideaTitle ?? null,
      changedAt: change.at,
      changedBy: change.by,
    })),
  );
}

function toWaitRow(wait: RecordWait): typeof waits.$inferInsert {
  return {
    waitingKind: wait.waiting.kind,
    waitingId: wait.waiting.id,
    waitsForKind: wait.waitsFor.kind,
    waitsForId: wait.waitsFor.id,
    addedAt: wait.addedAt,
    addedBy: wait.addedBy,
  };
}

function toRecordWait(row: WaitRow): RecordWait {
  return {
    waiting: { kind: row.waitingKind, id: row.waitingId },
    waitsFor: { kind: row.waitsForKind, id: row.waitsForId },
    addedAt: row.addedAt,
    addedBy: authorOf(row.addedBy),
  };
}

function toWaitChange(row: WaitChangeRow): WaitChange {
  return {
    record: { kind: row.recordKind, id: row.recordId },
    change: row.change,
    name: row.name,
    ideaTitle: row.ideaTitle ?? undefined,
    at: row.changedAt,
    by: authorOf(row.changedBy),
  };
}
