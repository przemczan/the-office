import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { readFile } from "node:fs/promises";
import { asc, eq, inArray, sql, TransactionRollbackError, type SQL } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../../../../platform/database/database.js";
import { moveAttachment } from "../../domain/attachment-changes.js";
import { dropIdea, shapeIdeaIntoTask } from "../../domain/idea-changes.js";
import { IdeaNotFound } from "../../domain/idea-not-found.js";
import { confirmInitiative, createInitiative } from "../../domain/initiative-changes.js";
import {
  InitiativePlanningStarted,
  InitiativeStateChanged,
} from "../../domain/initiative-events.js";
import { InitiativeNotFound } from "../../domain/initiative-not-found.js";
import { InitiativeRefused } from "../../domain/initiative-refused.js";
import { boardOrder, orderAfter } from "../../domain/manual-order.js";
import type { BoardFilters } from "../../domain/saved-view.js";
import type { Task } from "../../domain/task.js";
import { changePriority, createTask, reorderTask } from "../../domain/task-changes.js";
import { TaskStateChanged } from "../../domain/task-events.js";
import { TaskNotFound } from "../../domain/task-not-found.js";
import { ANN_LEE, aLink, anIdea, aPlanningThread, BEN_ITO } from "../../domain/work.fixtures.js";
import { PostgresAttachmentRepository } from "./postgres-attachment-repository.js";
import { PostgresIdeaRepository } from "./postgres-idea-repository.js";
import { PostgresInitiativeRepository } from "./postgres-initiative-repository.js";
import { PostgresTaskRepository } from "./postgres-task-repository.js";
import { savedViews } from "./saved-views.schema.js";
import {
  initiatives as initiativeRows,
  tasks as taskRows,
  taskStateChanges,
} from "./work.schema.js";
import {
  aProjectId,
  startWorkRepositories,
  workRecords,
} from "./postgres-work-repositories.fixtures.js";

let app: INestApplication;
let ideas: PostgresIdeaRepository;
let tasks: PostgresTaskRepository;
let attachments: PostgresAttachmentRepository;
let initiatives: PostgresInitiativeRepository;
let database: Database;

beforeAll(async () => {
  ({ app, ideas, initiatives, tasks, attachments, database } = await startWorkRepositories());
});

afterAll(async () => {
  await app.close();
});

const { createdTask, anInitiativeId, boardOf } = workRecords(() => ({ ideas, tasks }));

describe("PostgresTaskRepository", () => {
  it("applies a change and saves nothing when it changes nothing", async () => {
    const task = await createdTask(aProjectId());

    const changed = await tasks.update(task.id, (stored) => changePriority(stored, "high"));
    const unchanged = await tasks.update(task.id, (stored) => changePriority(stored, "high"));

    expect(changed.task.priority).toBe("high");
    expect(unchanged).toEqual({ task: changed.task, event: undefined });
    await expect(tasks.find(task.id)).resolves.toEqual(changed.task);
  });

  it("keeps when the Task ended as stored", async () => {
    const task = await createdTask(aProjectId());
    const endedAt = new Date("2026-11-09T10:00:00.000Z");

    await tasks.update(task.id, (stored) => ({
      task: { ...stored, state: "dropped", endedAt },
      event: new TaskStateChanged(stored.id, stored.state, "dropped"),
    }));

    expect((await tasks.find(task.id))?.endedAt).toEqual(endedAt);
  });

  it("reorders a Task between its neighbours as stored", async () => {
    const projectId = aProjectId();
    const first = await createdTask(projectId, { title: "First" });
    const second = await createdTask(projectId, { title: "Second" });
    const third = await createdTask(projectId, { title: "Third" });

    await tasks.reorder(third.id, { above: first.id, below: second.id }, reorderTask);

    await expect(boardOf(projectId)).resolves.toEqual(["First", "Third", "Second"]);
  });

  it("creates a Task last after one moved to the top took a key Postgres would sort differently", async () => {
    const projectId = aProjectId();
    const top = await createdTask(projectId, { title: "Top" });
    const moved = await createdTask(projectId, { title: "Moved" });
    // A key before the board's first can take an upper-case head, which sorts after lower case in
    // Postgres's default collation but before it in code.
    const board = (await tasks.list())
      .toSorted(boardOrder)
      // Backlog's column only: other files' Tasks in other states may sort first.
      .filter((task) => task.state === "backlog" && task.priority === "normal");
    await tasks.reorder(moved.id, { above: undefined, below: board[0]?.id }, reorderTask);
    const created = await createdTask(projectId, { title: "Created" });

    expect(created.order > top.order).toBe(true);
    await expect(boardOf(projectId)).resolves.toEqual(["Moved", "Top", "Created"]);
  });

  it("refuses an unknown Task or neighbour", async () => {
    const task = await createdTask(aProjectId());
    const missing = randomUUID();

    await expect(tasks.update(missing, (stored) => changePriority(stored, "low"))).rejects.toThrow(
      new TaskNotFound(missing),
    );
    await expect(
      tasks.reorder(task.id, { above: missing, below: undefined }, reorderTask),
    ).rejects.toThrow(new TaskNotFound(missing));
  });

  it("knows no Task by an id that isn't a uuid, such as one an Agent mistyped", async () => {
    expect(await tasks.find("task-7")).toBeUndefined();
    await expect(tasks.update("task-7", (stored) => changePriority(stored, "low"))).rejects.toThrow(
      new TaskNotFound("task-7"),
    );
  });
});

describe("PostgresIdeaRepository", () => {
  it("applies a change to the Idea as stored", async () => {
    const idea = anIdea({ id: randomUUID() });
    await ideas.add(idea);
    const at = new Date("2026-10-25T12:00:00.000Z");

    const { idea: dropped } = await ideas.update(idea.id, (stored) => dropIdea(stored, at));

    await expect(ideas.find(idea.id)).resolves.toEqual(dropped);
    expect(dropped).toMatchObject({ state: "dropped", droppedAt: at });
  });

  it("shapes an Idea into a Task, moving its Attachments, all at once", async () => {
    const projectId = aProjectId();
    const idea = anIdea({ id: randomUUID(), projectId });
    await ideas.add(idea);
    const link = aLink({ id: randomUUID(), owner: { kind: "idea", ideaId: idea.id } });
    await attachments.add(link);
    const taskId = randomUUID();

    const shaped = await ideas.shape(idea.id, (stored, storedAttachments, takenOrders) => ({
      ...shapeIdeaIntoTask(
        stored,
        { id: taskId, projectId },
        { order: orderAfter(takenOrders), createdBy: ANN_LEE },
        new Date("2026-10-25T12:00:00.000Z"),
      ),
      moves: storedAttachments.map((attachment) =>
        moveAttachment(attachment, { kind: "task", taskId }),
      ),
    }));

    await expect(ideas.find(idea.id)).resolves.toEqual(shaped.ideaShaped.idea);
    await expect(tasks.find(taskId)).resolves.toEqual(shaped.taskCreated.task);
    await expect(attachments.listOf({ kind: "task", taskId })).resolves.toEqual([
      { ...link, owner: { kind: "task", taskId } },
    ]);
    await expect(attachments.listOf({ kind: "idea", ideaId: idea.id })).resolves.toEqual([]);
  });

  it("saves nothing of a shaping that fails", async () => {
    const idea = anIdea({ id: randomUUID(), state: "shaped" });
    await ideas.add(idea);
    const taskId = randomUUID();

    await expect(
      ideas.shape(idea.id, (stored) => ({
        ...shapeIdeaIntoTask(
          stored,
          { id: taskId, projectId: "admin-panel" },
          { order: "a0", createdBy: ANN_LEE },
          new Date(),
        ),
        moves: [],
      })),
    ).rejects.toThrow("This Idea is already shaped.");
    await expect(tasks.find(taskId)).resolves.toBeUndefined();
  });

  it("refuses an unknown Idea", async () => {
    const missing = randomUUID();

    await expect(ideas.update(missing, (stored) => dropIdea(stored, new Date()))).rejects.toThrow(
      new IdeaNotFound(missing),
    );
  });

  it("knows no Idea or Initiative by an id that isn't a uuid", async () => {
    expect(await ideas.find("idea-7")).toBeUndefined();
    await expect(ideas.update("idea-7", (stored) => dropIdea(stored, new Date()))).rejects.toThrow(
      new IdeaNotFound("idea-7"),
    );
    expect(await initiatives.find("initiative-7")).toBeUndefined();
    expect(await initiatives.findAll(["initiative-7"])).toEqual([]);
  });
});

describe("PostgresInitiativeRepository", () => {
  it("refuses an unknown Initiative or Task", async () => {
    const task = await createdTask(aProjectId());
    const initiativeId = await anInitiativeId();
    const missing = randomUUID();

    await expect(initiatives.changeTask(missing, task.id, () => undefined)).rejects.toThrow(
      new InitiativeNotFound(missing),
    );
    await expect(initiatives.changeTask(initiativeId, missing, () => undefined)).rejects.toThrow(
      new TaskNotFound(missing),
    );
  });

  it("reads the Initiatives asked for together, each once, leaving out those there aren't", async () => {
    const [one, other] = [await anInitiativeId(), await anInitiativeId()];

    const read = await initiatives.findAll([one, randomUUID(), other, one]);

    expect(read).toHaveLength(2);
    expect(read).toEqual(
      expect.arrayContaining([await initiatives.find(one), await initiatives.find(other)]),
    );
    expect(await initiatives.findAll([])).toEqual([]);
  });

  it("saves an Initiative created from no Idea and reads it back", async () => {
    const created = createInitiative(
      { name: `Single sign-on ${randomUUID()}`, outcome: "People sign in once." },
      randomUUID(),
      { kind: "person", roleKey: "cto" },
      new Date("2026-11-12T10:00:00.000Z"),
    );

    await initiatives.insert(created);

    const [row] = await database
      .select({ originIdeaId: initiativeRows.originIdeaId })
      .from(initiativeRows)
      .where(eq(initiativeRows.id, created.initiative.id));
    expect(row?.originIdeaId).toBeNull();
    expect(await initiatives.find(created.initiative.id)).toEqual(created.initiative);
    await database.delete(initiativeRows).where(eq(initiativeRows.id, created.initiative.id));
  });

  it("keeps every planning Thread the Initiative opened, in order, and reads them back, still writing the old columns", async () => {
    const created = createInitiative(
      { name: `Usage exports ${randomUUID()}`, outcome: "Usage exports as CSV." },
      randomUUID(),
      ANN_LEE,
      new Date("2026-11-12T10:00:00.000Z"),
    );
    await initiatives.insert(created);
    const id = created.initiative.id;
    const first = aPlanningThread({
      threadId: randomUUID(),
      autoMode: true,
      openedAt: new Date("2026-11-12T11:00:00.000Z"),
    });
    const second = aPlanningThread({
      threadId: randomUUID(),
      withUser: true,
      by: BEN_ITO,
      openedAt: new Date("2026-11-12T12:00:00.000Z"),
    });
    const open = async (thread: typeof first) =>
      initiatives.update(id, (initiative) => ({
        initiative: { ...initiative, planningThreads: [...initiative.planningThreads, thread] },
        event: new InitiativePlanningStarted(id, thread.threadId, thread.autoMode),
      }));

    await open(first);
    await open(second);

    expect(created.initiative.planningThreads).toEqual([]);
    expect((await initiatives.find(id))?.planningThreads).toEqual([first, second]);
    const [oldColumns] = await database
      .select({
        planningThreadId: initiativeRows.planningThreadId,
        planningThreadIds: initiativeRows.planningThreadIds,
        planningStartedBy: initiativeRows.planningStartedBy,
        planningAutoMode: initiativeRows.planningAutoMode,
        planningWithUser: initiativeRows.planningWithUser,
      })
      .from(initiativeRows)
      .where(eq(initiativeRows.id, id));
    // The release before reads these after a rollback: they still name the latest, and every one.
    expect(oldColumns).toEqual({
      planningThreadId: second.threadId,
      planningThreadIds: [first.threadId, second.threadId],
      planningStartedBy: BEN_ITO,
      planningAutoMode: false,
      planningWithUser: true,
    });
    await database.delete(initiativeRows).where(eq(initiativeRows.id, id));
  });
});

/** What `read` found, with its changes undone: every test file shares the record. */
async function rolledBack<Result>(
  read: (transaction: Parameters<Parameters<Database["transaction"]>[0]>[0]) => Promise<Result>,
): Promise<Result> {
  let result: Result | undefined;
  await database
    .transaction(async (transaction) => {
      result = await read(transaction);
      transaction.rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof TransactionRollbackError)) throw error;
    });
  if (result === undefined) throw new Error("Nothing was read.");
  return result;
}

/** A Task of the Initiative in `state`, its creation kept. */
async function aTaskOf(initiativeId: string, state: Task["state"]): Promise<Task> {
  const task = await createdTask(aProjectId());
  await database.update(taskRows).set({ initiativeId, state }).where(eq(taskRows.id, task.id));
  return { ...task, initiativeId, state };
}

function rowOf(task: Task): SQL | undefined {
  return eq(taskRows.id, task.id);
}

describe("PostgresInitiativeRepository.updateWithTasks", () => {
  it("saves the Initiative and its Tasks' moves together, keeping each move", async () => {
    const initiativeId = await anInitiativeId();
    const shaping = await aTaskOf(initiativeId, "shaping");
    const planning = await aTaskOf(initiativeId, "planning");

    const { initiative, taskChanges } = await initiatives.updateWithTasks(
      initiativeId,
      (held, heldTasks) => confirmInitiative(held, heldTasks, undefined, ANN_LEE),
    );

    expect(initiative.state).toBe("active");
    expect(taskChanges.map(({ task }) => task.id)).toEqual([shaping.id]);
    expect((await tasks.find(shaping.id))?.state).toBe("backlog");
    expect((await tasks.find(planning.id))?.state).toBe("planning");
    expect((await tasks.stateChangesOf(shaping.id)).at(-1)).toMatchObject({
      from: "shaping",
      to: "backlog",
      by: ANN_LEE,
    });
  });

  it("saves nothing when a change is refused or changes nothing", async () => {
    const initiativeId = await anInitiativeId();
    const shaping = await aTaskOf(initiativeId, "shaping");
    await initiatives.update(initiativeId, (initiative) => ({
      initiative: { ...initiative, state: "active" },
      event: new InitiativeStateChanged(initiativeId, "shaping", "active"),
    }));

    await expect(
      initiatives.updateWithTasks(initiativeId, (held, heldTasks) =>
        confirmInitiative(held, heldTasks, undefined, ANN_LEE),
      ),
    ).rejects.toThrow(InitiativeRefused);
    await expect(initiatives.updateWithTasks(initiativeId, () => undefined)).resolves.toMatchObject(
      { event: undefined, taskChanges: [] },
    );
    expect((await tasks.find(shaping.id))?.state).toBe("shaping");
  });

  it("refuses an unknown Initiative", async () => {
    const missing = randomUUID();

    await expect(initiatives.updateWithTasks(missing, () => undefined)).rejects.toThrow(
      new InitiativeNotFound(missing),
    );
  });
});

describe("migration 0096", () => {
  it("moves the Backlog Tasks of shaping Initiatives to Shaping, the move in their records", async () => {
    const migration = await readFile(
      new URL("../../../../../drizzle/0096_tasks_in_shaping.sql", import.meta.url),
      "utf8",
    );
    const shaping = await anInitiativeId();
    const active = await anInitiativeId();
    const backlog = await createdTask(aProjectId());
    const planning = await createdTask(aProjectId());
    const ofActive = await createdTask(aProjectId());
    const outside = await createdTask(aProjectId());

    const after = await rolledBack(async (transaction) => {
      await transaction
        .update(initiativeRows)
        .set({ state: "active" })
        .where(eq(initiativeRows.id, active));
      await transaction.update(taskRows).set({ initiativeId: shaping }).where(rowOf(backlog));
      await transaction
        .update(taskRows)
        .set({ initiativeId: shaping, state: "planning" })
        .where(rowOf(planning));
      await transaction.update(taskRows).set({ initiativeId: active }).where(rowOf(ofActive));
      for (const statement of migration.split("--> statement-breakpoint")) {
        await transaction.execute(sql.raw(statement));
      }
      const stateOf = async (task: Task) =>
        (await transaction.select().from(taskRows).where(rowOf(task)))[0]?.state;
      const movesOf = (task: Task) =>
        transaction
          .select()
          .from(taskStateChanges)
          .where(eq(taskStateChanges.taskId, task.id))
          .orderBy(asc(taskStateChanges.id));
      return {
        states: [
          await stateOf(backlog),
          await stateOf(planning),
          await stateOf(ofActive),
          await stateOf(outside),
        ],
        backlogMoves: await movesOf(backlog),
        planningMoves: await movesOf(planning),
      };
    });

    expect(after.states).toEqual(["shaping", "planning", "backlog", "backlog"]);
    expect(after.backlogMoves.at(-1)).toMatchObject({
      fromState: "backlog",
      toState: "shaping",
      changedBy: { kind: "office", reason: "its Initiative is still being shaped" },
    });
    expect(after.planningMoves).toHaveLength(1);
  });
});

/** A row of a Task's move, as the user made it. */
function move(task: Task, from: Task["state"], to: Task["state"], at: Date) {
  return { taskId: task.id, fromState: from, toState: to, changedAt: at, changedBy: ANN_LEE };
}

describe("migration 0110", () => {
  it("dates each ended Initiative's end by its Tasks' moves where one dates it", async () => {
    const migration = await readFile(
      new URL("../../../../../drizzle/0110_initiative_ended_at.sql", import.meta.url),
      "utf8",
    );
    const [done, droppedShaping, droppedActive, active] = [
      await anInitiativeId(),
      await anInitiativeId(),
      await anInitiativeId(),
      await anInitiativeId(),
    ];
    const earlier = new Date("2026-09-01T10:00:00.000Z");
    const later = new Date("2026-09-03T10:00:00.000Z");
    const dropMoment = new Date("2026-09-05T10:00:00.000Z");
    const doneTask = await aTaskOf(done, "done");
    const droppedTask = await aTaskOf(done, "dropped");
    const shapingTask = await aTaskOf(droppedShaping, "dropped");
    const leftTask = await aTaskOf(droppedActive, "dropped");
    const activeTask = await aTaskOf(active, "done");

    const endedAt = await rolledBack(async (transaction) => {
      for (const [id, state] of [
        [done, "done"],
        [droppedShaping, "dropped"],
        [droppedActive, "dropped"],
        [active, "active"],
      ] as const) {
        await transaction.update(initiativeRows).set({ state }).where(eq(initiativeRows.id, id));
      }
      await transaction.insert(taskStateChanges).values([
        move(doneTask, "in-progress", "done", earlier),
        move(droppedTask, "backlog", "dropped", later),
        move(shapingTask, "shaping", "dropped", dropMoment),
        // Dropped by the user on its own, before its Initiative dropped while Active.
        move(leftTask, "backlog", "dropped", earlier),
        move(activeTask, "in-progress", "done", later),
      ]);
      for (const statement of migration.split("--> statement-breakpoint")) {
        await transaction.execute(sql.raw(statement));
      }
      const rows = await transaction
        .select({ id: initiativeRows.id, endedAt: initiativeRows.endedAt })
        .from(initiativeRows)
        .where(inArray(initiativeRows.id, [done, droppedShaping, droppedActive, active]));
      return new Map(rows.map((row) => [row.id, row.endedAt]));
    });

    expect(endedAt.get(done)).toEqual(later);
    expect(endedAt.get(droppedShaping)).toEqual(dropMoment);
    expect(endedAt.get(droppedActive)).toBeNull();
    expect(endedAt.get(active)).toBeNull();
  });
});

describe("migration 0122", () => {
  it("dates each Done or Dropped Task's end by its last move to Done or Dropped", async () => {
    const migration = await readFile(
      new URL("../../../../../drizzle/0122_task_ended_at.sql", import.meta.url),
      "utf8",
    );
    const initiativeId = await anInitiativeId();
    const earlier = new Date("2026-09-01T10:00:00.000Z");
    const later = new Date("2026-09-03T10:00:00.000Z");
    const reopened = await aTaskOf(initiativeId, "dropped");
    const done = await aTaskOf(initiativeId, "done");
    const undated = await aTaskOf(initiativeId, "done");
    const backlog = await aTaskOf(initiativeId, "backlog");
    const weighed = [reopened, done, undated, backlog];

    const endedAt = await rolledBack(async (transaction) => {
      await transaction
        .insert(taskStateChanges)
        .values([
          move(reopened, "in-progress", "done", earlier),
          move(reopened, "done", "dropped", later),
          move(done, "in-progress", "done", earlier),
          move(backlog, "backlog", "dropped", earlier),
          move(backlog, "dropped", "backlog", later),
        ]);
      // The column is there already; only the filling is run again.
      for (const statement of migration.split("--> statement-breakpoint")) {
        if (!statement.includes("ALTER TABLE")) await transaction.execute(sql.raw(statement));
      }
      const rows = await transaction
        .select({ id: taskRows.id, endedAt: taskRows.endedAt })
        .from(taskRows)
        .where(
          inArray(
            taskRows.id,
            weighed.map(({ id }) => id),
          ),
        );
      return new Map(rows.map((row) => [row.id, row.endedAt]));
    });

    expect(endedAt.get(reopened.id)).toEqual(later);
    expect(endedAt.get(done.id)).toEqual(earlier);
    expect(endedAt.get(undated.id)).toBeNull();
    expect(endedAt.get(backlog.id)).toBeNull();
  });
});

const aSavedView = (filters: BoardFilters & { readonly tags?: readonly string[] }) => ({
  id: randomUUID(),
  name: `View ${randomUUID()}`,
  filters,
  savedAt: new Date(),
});

describe("migration 0097", () => {
  it("takes Tags out of the Saved views, removing those left with no filters", async () => {
    const migration = await readFile(
      new URL("../../../../../drizzle/0097_saved_views_without_tags.sql", import.meta.url),
      "utf8",
    );
    const onlyTags = aSavedView({ tags: ["ble"] });
    const tagsAndOthers = aSavedView({ tags: ["ble"], priority: "high", blocked: true });
    const noTags = aSavedView({ query: "flash" });

    const after = await rolledBack(async (transaction) => {
      await transaction.insert(savedViews).values([onlyTags, tagsAndOthers, noTags]);
      for (const statement of migration.split("--> statement-breakpoint")) {
        await transaction.execute(sql.raw(statement));
      }
      return transaction
        .select()
        .from(savedViews)
        .where(inArray(savedViews.id, [onlyTags.id, tagsAndOthers.id, noTags.id]));
    });

    expect(after).toHaveLength(2);
    expect(after).toContainEqual(
      expect.objectContaining({
        name: tagsAndOthers.name,
        filters: { priority: "high", blocked: true },
      }),
    );
    expect(after).toContainEqual(
      expect.objectContaining({ name: noTags.name, filters: { query: "flash" } }),
    );
  });
});

describe("work tables", () => {
  it("refuse two Tasks with one order key", async () => {
    const task = await createdTask(aProjectId());

    await expect(
      tasks.create(() =>
        createTask(
          randomUUID(),
          { title: "Twin", projectId: task.projectId, priority: "normal" },
          {
            order: task.order,
            originIdeaId: undefined,
            initiativeId: undefined,
            createdBy: ANN_LEE,
          },
          new Date(),
        ),
      ),
    ).rejects.toMatchObject({ cause: { constraint: "tasks_order_key" } });
  });
});
