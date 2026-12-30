import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  arrayContains,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  not,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { forgettingReads, readKey, readOnce } from "../../../../platform/database/read-scope.js";
import { afterCursor, newestFirst } from "../../../../platform/database/page-sql.js";
import { retriedTransaction } from "../../../../platform/database/retried-transaction.js";
import type { DoneTaskEstimate } from "../../domain/done-task-estimate.js";
import type { DomainEvent } from "../../../../platform/events/domain-event.js";
import type {
  InitiativePublishingTask,
  InitiativeTaskCount,
  InitiativeTaskId,
} from "../../domain/initiative-task-counts.js";
import type { Neighbours } from "../../domain/manual-order.js";
import {
  WAITS_ON_YOU_IN_ITS_STATE,
  WORK_FILTER_STATES,
  WORK_FILTERS,
  type WorkFilter,
} from "../../domain/person-tasks.js";
import { ARCHIVE_PAGE_SIZE } from "../../domain/initiative-archive.js";
import { OFF_BOARD_TASK_KINDS } from "../../domain/off-board-task.js";
import type { ProjectFilter } from "../../domain/project-filter.js";
import type { TaskMatch } from "../../domain/search.js";
import type { StateChange } from "../../domain/state-change.js";
import type { Task, TaskMadeFor, TaskState, TaskSummary } from "../../domain/task.js";
import type { ArchivedTasksPage, ArchivedTasksSearch } from "../../domain/task-archive.js";
import type { TaskChange } from "../../domain/task-changes.js";
import type { DependencyChanges } from "../../domain/task-dependencies.js";
import type { TaskCreated, TaskReordered } from "../../domain/task-events.js";
import { STARTED_STATES, type ReadinessParts } from "../../domain/task-states.js";
import {
  TaskRepository,
  type NeighbourIds,
  type NewestTasksQuery,
  type PersonsTasksRead,
  type PersonsTasksQuery,
  type TaskUpdate,
} from "../../ports/task-repository.js";
import { boardOrderOf } from "./board-order.js";
import { filesSpaceChanges, workFilesSpaceMentions } from "./files-space-links.schema.js";
import { idStartingWith } from "./id-prefix.js";
import { matching, taskSearchVector } from "./search-vector.js";
import { queue, queueStays } from "./queue.schema.js";
import { tasks, taskStateChanges } from "./work.schema.js";
import {
  changeDependenciesHeld,
  heldTask,
  canBeRowId,
  holdManualOrder,
  holdStarts,
  insertTask,
  isAnyUuid,
  saveTask,
  stateChangesOf,
  takenOrders,
  TASK_SUMMARY_COLUMNS,
  toTask,
  inTaskStates,
  toTaskSummary,
} from "./work-rows.js";
import { changeEveryDependencyCheckingWaits } from "./wait-rows.js";

/** A Task's state as `taskStateOf` reads it from its row, for a query that groups by it. */
const STATE = sql<TaskState>`case when ${tasks.state} = 'paused' and ${tasks.parkedAt} is not null then 'parked' else ${tasks.state} end`;

/** When a Task was added, to the millisecond a Date holds, so Tasks order here as they do in code. */
const ADDED_AT = sql`date_trunc('milliseconds', ${tasks.createdAt})`;

/** Every character `String.trim` takes off, as a blank Plan is judged. */
const BLANKS =
  "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff";

@Injectable()
export class PostgresTaskRepository extends TaskRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async create(
    create: (takenOrders: readonly string[]) => TaskChange<TaskCreated>,
  ): Promise<TaskChange<TaskCreated>> {
    return forgettingReads(() =>
      this.database.transaction(async (transaction) => {
        await holdManualOrder(transaction);
        const created = create(await takenOrders(transaction));
        await insertTask(transaction, created);
        return created;
      }),
    );
  }

  async discardNeverStarted(id: string): Promise<boolean> {
    if (!canBeRowId(id)) return false;
    return forgettingReads(() =>
      this.database.transaction(async (transaction) => {
        const [held] = await transaction
          .select({ state: tasks.state })
          .from(tasks)
          .where(eq(tasks.id, id))
          .for("update");
        if (held?.state !== "ready") return false;
        const [queued] = await transaction
          .select({ taskId: queue.taskId })
          .from(queue)
          .where(eq(queue.taskId, id));
        if (queued) return false;
        await transaction.delete(taskStateChanges).where(eq(taskStateChanges.taskId, id));
        await transaction.delete(queueStays).where(eq(queueStays.taskId, id));
        // Kept by the Task's id alone, with no foreign key: they would count it in Linked from.
        await transaction
          .delete(workFilesSpaceMentions)
          .where(
            and(
              inArray(workFilesSpaceMentions.recordKind, ["description", "plan", "handover-note"]),
              eq(workFilesSpaceMentions.recordId, id),
            ),
          );
        await transaction
          .delete(filesSpaceChanges)
          .where(and(eq(filesSpaceChanges.recordKind, "task"), eq(filesSpaceChanges.recordId, id)));
        await transaction.delete(tasks).where(eq(tasks.id, id));
        return true;
      }),
    );
  }

  find(id: string): Promise<Task | undefined> {
    return readOnce(readKey("tasks.find", id), async () => {
      if (!canBeRowId(id)) return undefined;
      const [row] = await this.database.select().from(tasks).where(eq(tasks.id, id));
      return row && toTask(row);
    });
  }

  list(): Promise<readonly Task[]> {
    return readOnce(readKey("tasks.list"), async () =>
      (await this.database.select().from(tasks)).map(toTask),
    );
  }

  async onTheBoardIn(projectId: string): Promise<readonly TaskSummary[]> {
    const rows = await this.database
      .select(TASK_SUMMARY_COLUMNS)
      .from(tasks)
      .where(and(isNull(tasks.archivedAt), eq(tasks.projectId, projectId)))
      .orderBy(...boardOrderOf(tasks));
    return rows.map(toTaskSummary);
  }

  finishedOnTheBoard(): Promise<readonly TaskSummary[]> {
    return this.summariesWhere(
      and(isNull(tasks.archivedAt), inArray(tasks.state, ["done", "dropped"])),
    );
  }

  summariesIn(states: readonly TaskState[]): Promise<readonly TaskSummary[]> {
    return readOnce(readKey("tasks.summariesIn", [...states].toSorted()), async () => {
      const rows = await this.database
        .select(TASK_SUMMARY_COLUMNS)
        .from(tasks)
        .where(inTaskStates(states))
        .orderBy(...boardOrderOf(tasks));
      return rows.map(toTaskSummary);
    });
  }

  inProject(projectId: string): Promise<readonly TaskSummary[]> {
    return this.summariesWhere(eq(tasks.projectId, projectId));
  }

  inInitiatives(initiativeIds: readonly string[]): Promise<readonly Task[]> {
    const rowIds = [...new Set(initiativeIds.filter(canBeRowId))].toSorted();
    if (rowIds.length === 0) return Promise.resolve([]);
    return readOnce(readKey("tasks.inInitiatives", rowIds), () =>
      this.tasksWhere(inArray(tasks.initiativeId, rowIds)),
    );
  }

  async countedByInitiative(
    initiativeIds?: readonly string[],
  ): Promise<readonly InitiativeTaskCount[]> {
    const rowIds = initiativeIds && [...new Set(initiativeIds.filter(canBeRowId))].toSorted();
    if (rowIds?.length === 0) return [];
    return readOnce(readKey("tasks.countedByInitiative", rowIds), async () => {
      const rows = await this.database
        .select({
          initiativeId: tasks.initiativeId,
          projectId: tasks.projectId,
          state: STATE,
          count: count(),
          firstAddedAt: sql`min(${tasks.createdAt})`.mapWith(tasks.createdAt),
        })
        .from(tasks)
        .where(rowIds ? isAnyUuid(tasks.initiativeId, rowIds) : isNotNull(tasks.initiativeId))
        .groupBy(tasks.initiativeId, tasks.projectId, STATE)
        .orderBy(
          sql`min(${ADDED_AT})`,
          sql`(array_agg(${tasks.id} order by ${ADDED_AT}, ${tasks.id}))[1]`,
        );
      return rows.flatMap(({ initiativeId, ...counted }) =>
        initiativeId === null ? [] : [{ initiativeId, ...counted }],
      );
    });
  }

  async idsByInitiative(): Promise<ReadonlyMap<string, readonly InitiativeTaskId[]>> {
    const rows = await this.database
      .select({ id: tasks.id, projectId: tasks.projectId, initiativeId: tasks.initiativeId })
      .from(tasks)
      .where(isNotNull(tasks.initiativeId))
      .orderBy(ADDED_AT, asc(tasks.id));
    const byInitiative = new Map<string, InitiativeTaskId[]>();
    for (const { id, projectId, initiativeId } of rows) {
      if (initiativeId === null) continue;
      const ofInitiative = byInitiative.get(initiativeId) ?? [];
      ofInitiative.push({ id, projectId });
      byInitiative.set(initiativeId, ofInitiative);
    }
    return byInitiative;
  }

  async publishingTasks(): Promise<readonly InitiativePublishingTask[]> {
    const rows = await this.database
      .select({ initiativeId: tasks.initiativeId, projectId: tasks.projectId, state: STATE })
      .from(tasks)
      .where(and(isNotNull(tasks.initiativeId), eq(tasks.madeFor, "publishing")));
    return rows.flatMap(({ initiativeId, projectId, state }) =>
      initiativeId === null ? [] : [{ initiativeId, projectId, state, madeFor: "publishing" }],
    );
  }

  async readinessPartsIn(
    states: readonly TaskState[],
  ): Promise<ReadonlyMap<string, ReadinessParts>> {
    const rows = await this.database
      .select({
        id: tasks.id,
        hasPlan: sql<boolean>`btrim(${tasks.plan}, ${BLANKS}) <> ''`,
        planConfirmed: tasks.planConfirmed,
        hasDefinitionOfDone: sql<boolean>`cardinality(${tasks.definitionOfDone}) > 0`,
        definitionOfDoneConfirmed: tasks.definitionOfDoneConfirmed,
        pipelineChosen: sql<boolean>`${tasks.pipelineId} is not null`,
        pipelineProposed: sql<boolean>`${tasks.proposedPipeline} is not null`,
      })
      .from(tasks)
      .where(and(isNull(tasks.archivedAt), inTaskStates(states)));
    return new Map(rows.map(({ id, ...parts }) => [id, parts]));
  }

  async onPipelines(pipelineIds: readonly string[]): Promise<readonly TaskSummary[]> {
    if (pipelineIds.length === 0) return [];
    return this.summariesWhere(inArray(tasks.pipelineId, [...new Set(pipelineIds)]));
  }

  async linkedTo(taskId: string): Promise<readonly Task[]> {
    if (!canBeRowId(taskId)) return [];
    return this.tasksWhere(
      or(
        arrayContains(tasks.blockedBy, [taskId]),
        eq(tasks.resolvesTaskId, taskId),
        eq(tasks.causedByTaskId, taskId),
        eq(tasks.duplicateOfTaskId, taskId),
      ),
    );
  }

  async fromExperiment(experimentId: string): Promise<readonly TaskSummary[]> {
    return this.summariesWhere(eq(tasks.fromExperimentId, experimentId));
  }

  async forgetExperiment(experimentId: string): Promise<void> {
    await forgettingReads(() =>
      this.database
        .update(tasks)
        .set({ fromExperimentId: null })
        .where(eq(tasks.fromExperimentId, experimentId)),
    );
  }

  async tagsInUse(): Promise<readonly string[]> {
    const rows = await this.database
      .selectDistinct({ tag: sql<string>`unnest(${tasks.tags})` })
      .from(tasks);
    return rows.map(({ tag }) => tag);
  }

  async onTheBoard(match?: TaskMatch): Promise<readonly TaskSummary[]> {
    const rows = await this.database
      .select(TASK_SUMMARY_COLUMNS)
      .from(tasks)
      .where(and(isNull(tasks.archivedAt), match && matchingTask(match)))
      .orderBy(...boardOrderOf(tasks));
    return rows.map(toTaskSummary);
  }

  async archived(): Promise<readonly TaskSummary[]> {
    const rows = await this.database
      .select(TASK_SUMMARY_COLUMNS)
      .from(tasks)
      .where(isNotNull(tasks.archivedAt))
      .orderBy(desc(tasks.archivedAt), asc(tasks.id));
    return rows.map(toTaskSummary);
  }

  async archivedPage({
    match,
    state,
    page,
    projects,
  }: ArchivedTasksSearch): Promise<ArchivedTasksPage> {
    const matches = and(
      isNotNull(tasks.archivedAt),
      match && matchingTask(match),
      inProjects(projects),
    );
    const [countRows, pageRows] = await Promise.all([
      this.database
        .select({ state: tasks.state, count: count() })
        .from(tasks)
        .where(matches)
        .groupBy(tasks.state),
      this.database
        .select(TASK_SUMMARY_COLUMNS)
        .from(tasks)
        .where(and(matches, state === "all" ? undefined : eq(tasks.state, state)))
        // The one that ended last on top; one nothing dates sinks below every dated one.
        .orderBy(sql`${tasks.endedAt} DESC NULLS LAST`, desc(tasks.archivedAt), asc(tasks.id))
        .limit(ARCHIVE_PAGE_SIZE)
        .offset((page - 1) * ARCHIVE_PAGE_SIZE),
    ]);
    const countOf = (wanted: TaskState) =>
      countRows.find((row) => row.state === wanted)?.count ?? 0;
    return {
      tasks: pageRows.map(toTaskSummary),
      counts: { done: countOf("done"), dropped: countOf("dropped") },
    };
  }

  madeFor(madeFor: TaskMadeFor, projectId?: string): Promise<readonly Task[]> {
    return readOnce(readKey("tasks.madeFor", madeFor, projectId), () =>
      this.tasksWhere(
        and(
          eq(tasks.madeFor, madeFor),
          projectId === undefined ? undefined : eq(tasks.projectId, projectId),
        ),
      ),
    );
  }

  inStates(states: readonly TaskState[]): Promise<readonly Task[]> {
    return readOnce(readKey("tasks.inStates", [...states].toSorted()), () =>
      this.tasksWhere(inTaskStates(states)),
    );
  }

  pausedByUsageWindowOn(engineId: string): Promise<readonly Task[]> {
    return this.tasksWhere(
      and(
        eq(tasks.state, "paused"),
        eq(tasks.pausedBy, "usage-window"),
        eq(tasks.usageWindowEngineId, engineId),
      ),
    );
  }

  pausedByUsageWindow(): Promise<readonly TaskSummary[]> {
    return this.summariesWhere(and(eq(tasks.state, "paused"), eq(tasks.pausedBy, "usage-window")));
  }

  async droppedIds(): Promise<readonly string[]> {
    const rows = await this.database
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.state, "dropped"));
    return rows.map(({ id }) => id);
  }

  findAll(ids: readonly string[]): Promise<readonly Task[]> {
    const rowIds = [...new Set(ids.filter(canBeRowId))].toSorted();
    return readOnce(readKey("tasks.findAll", rowIds), () =>
      this.tasksWhere(inArray(tasks.id, rowIds)),
    );
  }

  private async tasksWhere(condition: SQL | undefined): Promise<readonly Task[]> {
    return (await this.database.select().from(tasks).where(condition)).map(toTask);
  }

  private async summariesWhere(condition: SQL | undefined): Promise<readonly TaskSummary[]> {
    const rows = await this.database.select(TASK_SUMMARY_COLUMNS).from(tasks).where(condition);
    return rows.map(toTaskSummary);
  }

  async personsTasks(query: PersonsTasksQuery): Promise<PersonsTasksRead> {
    const theirs = personsTasks(query);
    const shown = inProjects(query.projects);
    const inFilter = (filter: WorkFilter): SQL | undefined =>
      inWorkFilter(filter, query.withOpenDecisions);
    const counts = Object.fromEntries(
      WORK_FILTERS.map((filter) => [filter, countWhere(and(shown, inFilter(filter)))]),
    ) as Record<WorkFilter, SQL<number>>;
    const [rows, [counted]] = await Promise.all([
      this.database
        .select()
        .from(tasks)
        .where(
          and(
            theirs,
            shown,
            inFilter(query.filter),
            afterCursor(query.after, tasks.createdAt, tasks.id),
          ),
        )
        .orderBy(...newestFirst(tasks.createdAt, tasks.id))
        .limit(query.limit),
      this.database
        .select({
          ...counts,
          elsewhere: shown ? countWhere(not(shown)) : sql<number>`0`.mapWith(Number),
        })
        .from(tasks)
        .where(theirs),
    ]);
    const { elsewhere, ...filterCounts } = counted ?? { ...ZERO_COUNTS, elsewhere: 0 };
    return { tasks: rows.map(toTask), counts: filterCounts, elsewhere };
  }

  async newestCreated(query: NewestTasksQuery): Promise<readonly TaskSummary[]> {
    const { projects, initiativeId, state, after, limit } = query;
    if (initiativeId !== undefined && !canBeRowId(initiativeId)) return [];
    const rows = await this.database
      .select(TASK_SUMMARY_COLUMNS)
      .from(tasks)
      .where(
        and(
          or(isNull(tasks.madeFor), notInArray(tasks.madeFor, [...OFF_BOARD_TASK_KINDS])),
          inProjects(projects),
          initiativeId === undefined ? undefined : eq(tasks.initiativeId, initiativeId),
          state === undefined ? undefined : inTaskStates([state]),
          afterCursor(after, tasks.createdAt, tasks.id),
        ),
      )
      .orderBy(...newestFirst(tasks.createdAt, tasks.id))
      .limit(limit);
    return rows.map(toTaskSummary);
  }

  async stateChangesOf(taskId: string): Promise<readonly StateChange[]> {
    return stateChangesOf(this.database, taskId);
  }

  async doneSince(since: Date): Promise<readonly string[]> {
    const rows = await this.database
      .selectDistinct({ taskId: taskStateChanges.taskId })
      .from(taskStateChanges)
      .where(and(eq(taskStateChanges.toState, "done"), gte(taskStateChanges.changedAt, since)));
    return rows.map(({ taskId }) => taskId);
  }

  async doneTaskEstimates(since: Date | undefined): Promise<readonly DoneTaskEstimate[]> {
    const rows = await this.database
      .select({
        taskId: tasks.id,
        title: tasks.title,
        projectId: tasks.projectId,
        pipelineId: tasks.pipelineId,
        estimate: tasks.usageEstimateAtStart,
      })
      .from(tasks)
      .where(
        and(eq(tasks.state, "done"), since === undefined ? undefined : gte(tasks.endedAt, since)),
      );
    return rows.map(({ pipelineId, estimate, ...task }) => ({
      ...task,
      pipelineId: pipelineId ?? undefined,
      estimate: estimate ? { ...estimate, startedAt: new Date(estimate.startedAt) } : undefined,
    }));
  }

  async estimatesKeptSince(): Promise<Date | undefined> {
    // Every one is an ISO string in UTC, so the least as text is the earliest.
    const [row] = await this.database
      .select({ first: sql<string | null>`min(${tasks.usageEstimateAtStart} ->> 'startedAt')` })
      .from(tasks);
    return row?.first ? new Date(row.first) : undefined;
  }

  async update<Event extends DomainEvent>(
    id: string,
    change: (task: Task) => TaskChange<Event> | undefined,
  ): Promise<TaskUpdate<Event>> {
    return forgettingReads(() =>
      this.database.transaction(async (transaction) => {
        const task = await heldTask(transaction, id);
        return saveTask(transaction, task, change(task));
      }),
    );
  }

  async updateWithStateChanges<Event extends DomainEvent>(
    id: string,
    change: (
      task: Task,
      stateChanges: readonly StateChange[],
    ) => Promise<TaskChange<Event> | undefined>,
  ): Promise<TaskUpdate<Event>> {
    return forgettingReads(() =>
      this.database.transaction(async (transaction) => {
        const task = await heldTask(transaction, id);
        const changed = await change(task, await stateChangesOf(transaction, id));
        return saveTask(transaction, task, changed);
      }),
    );
  }

  async updateEveryStarted<Event extends DomainEvent>(
    change: (task: Task) => TaskChange<Event> | undefined,
  ): Promise<readonly TaskChange<Event>[]> {
    return forgettingReads(() =>
      retriedTransaction(this.database, async (transaction) => {
        await holdStarts(transaction);
        // In id order, as every hold of several Tasks takes them.
        const started = await transaction
          .select()
          .from(tasks)
          .where(inTaskStates(STARTED_STATES))
          .orderBy(asc(tasks.id))
          .for("update");
        const changes: TaskChange<Event>[] = [];
        for (const task of started.map(toTask)) {
          const changed = change(task);
          await saveTask(transaction, task, changed);
          if (changed) changes.push(changed);
        }
        return changes;
      }),
    );
  }

  async changeDependencies<Event extends DomainEvent>(
    id: string,
    change: (task: Task, tasks: readonly Task[]) => TaskChange<Event> | undefined,
  ): Promise<TaskUpdate<Event>> {
    return forgettingReads(() =>
      this.database.transaction((transaction) => changeDependenciesHeld(transaction, id, change)),
    );
  }

  async changeEveryDependency(
    id: string,
    change: (task: Task, tasks: readonly Task[]) => DependencyChanges,
  ): Promise<DependencyChanges> {
    return forgettingReads(() =>
      this.database.transaction((transaction) =>
        changeEveryDependencyCheckingWaits(transaction, id, change),
      ),
    );
  }

  async reorder(
    id: string,
    { above, below }: NeighbourIds,
    change: (
      task: Task,
      neighbours: Neighbours,
      takenOrders: readonly string[],
    ) => TaskChange<TaskReordered> | undefined,
  ): Promise<TaskUpdate<TaskReordered>> {
    return forgettingReads(() =>
      this.database.transaction(async (transaction) => {
        await holdManualOrder(transaction);
        const task = await heldTask(transaction, id);
        const neighbours = {
          above: above === undefined ? undefined : await heldTask(transaction, above),
          below: below === undefined ? undefined : await heldTask(transaction, below),
        };
        return saveTask(
          transaction,
          task,
          change(task, neighbours, await takenOrders(transaction, id)),
        );
      }),
    );
  }
}

const ZERO_COUNTS = Object.fromEntries(WORK_FILTERS.map((filter) => [filter, 0])) as Record<
  WorkFilter,
  number
>;

/** A Task matching all the words, or whose ID starts as the query does. */
function matchingTask({ words, idPrefix }: TaskMatch): SQL | undefined {
  return or(
    matching(taskSearchVector(tasks), words),
    idPrefix === undefined ? undefined : idStartingWith(tasks.id, idPrefix),
  );
}

/** The person's Tasks off the Archive: created by them, with a Thread with them, or a Stage. */
function personsTasks({ roleKey, withThreads, pipelineIds }: PersonsTasksQuery): SQL | undefined {
  return and(
    isNull(tasks.archivedAt),
    or(
      sql`${tasks.createdBy}->>'kind' = 'person' and ${tasks.createdBy}->>'roleKey' = ${roleKey}`,
      inArray(tasks.id, withThreads.filter(canBeRowId)),
      inArray(tasks.pipelineId, [...pipelineIds]),
    ),
  );
}

/** The Project filter's rule in the query; undefined while it shows every Project. */
function inProjects(projects: ProjectFilter): SQL | undefined {
  return projects === "all" ? undefined : inArray(tasks.projectId, [...projects]);
}

/** The Work filter's rule in the query (`WORK_FILTER_STATES`); undefined for All. */
function inWorkFilter(filter: WorkFilter, withOpenDecisions: readonly string[]): SQL | undefined {
  const states = WORK_FILTER_STATES[filter];
  if (states === undefined) return undefined;
  const inStates = inTaskStates(states);
  if (filter !== "waiting-on-you") return inStates;
  return or(
    inStates,
    and(
      inTaskStates(WAITS_ON_YOU_IN_ITS_STATE),
      inArray(tasks.id, withOpenDecisions.filter(canBeRowId)),
    ),
  );
}

function countWhere(condition: SQL | undefined): SQL<number> {
  return sql<number>`count(*) filter (where ${condition ?? sql`true`})`.mapWith(Number);
}
