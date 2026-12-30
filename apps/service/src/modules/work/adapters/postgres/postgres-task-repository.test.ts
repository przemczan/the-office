import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { inReadScope } from "../../../../platform/database/read-scope.js";
import { TaskService } from "../../application/task-service.js";
import { TaskTagsChanged } from "../../domain/task-events.js";
import { initiativeProjectIds } from "../../domain/initiative.js";
import { tasksByInitiative } from "../../domain/initiative-changes.js";
import { readinessLines, readinessLinesOf } from "../../domain/task-states.js";
import { boardOrder } from "../../domain/manual-order.js";
import { taskMatchOf } from "../../domain/search.js";
import type { Priority } from "../../domain/task.js";
import { ANN_LEE, anInitiative } from "../../domain/work.fixtures.js";
import { changeInitiativeEngine, changeTaskEngine } from "../../domain/work-engine.js";
import { InitiativeRepository } from "../../ports/initiative-repository.js";
import { TaskRepository } from "../../ports/task-repository.js";
import { startWorkApplication, type WorkApplication } from "../../work-application.fixtures.js";
import { initiatives, tasks } from "./work.schema.js";
import { toInitiativeRow } from "./work-rows.js";

let officeData: string;
let work: WorkApplication;

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-task-repository-"));
  work = await startWorkApplication(officeData);
});

afterAll(async () => {
  await work.app.close();
  await rm(officeData, { recursive: true, force: true });
});

function repository(): TaskRepository {
  return work.app.get(TaskRepository);
}

async function aTask(projectId: string, title = "Export button", priority: Priority = "normal") {
  return work.app
    .get(TaskService)
    .create({ title, projectId, priority, description: "A long story." }, ANN_LEE);
}

function database(): Database {
  return work.app.get<Database>(DATABASE);
}

/**
 * The Task placed at `order`. The keys given sort below every key The Office makes, so a new
 * Task placed after the greatest key on the shared board is placed as ever.
 */
async function placed(id: string, order: string): Promise<void> {
  await database().update(tasks).set({ order }).where(eq(tasks.id, id));
}

/** The Task Dropped and archived at `when`, as the Archive keeps it. */
async function archivedAt(id: string, when: Date): Promise<void> {
  await database()
    .update(tasks)
    .set({ state: "dropped", endedAt: when, archivedAt: when })
    .where(eq(tasks.id, id));
}

/** The Task with these columns set, as the records The Office keeps would set them. */
async function withColumns(id: string, columns: Partial<typeof tasks.$inferInsert>): Promise<void> {
  await database().update(tasks).set(columns).where(eq(tasks.id, id));
}

/** A Task of the Initiative in the Project, added `second` seconds into 1970, with these columns set. */
async function addedAt(
  initiativeId: string,
  projectId: string,
  second: number,
  columns: Partial<typeof tasks.$inferInsert> = {},
): Promise<void> {
  const { id } = await aTask(projectId);
  await withColumns(id, { initiativeId, createdAt: new Date(second * 1000), ...columns });
}

/** A new Initiative's id, of no Idea. */
async function anInitiativeId(): Promise<string> {
  const initiative = anInitiative({ id: randomUUID(), originIdeaId: undefined });
  await database().insert(initiatives).values(toInitiativeRow(initiative));
  return initiative.id;
}

async function boardIdsMatching(query: string): Promise<string[]> {
  return idsOf(await repository().onTheBoard(taskMatchOf(query)));
}

function idsOf(read: readonly { readonly id: string }[]): string[] {
  return read.map(({ id }) => id);
}

/** A word no other Task on the shared database holds. */
function aWord(): string {
  return `w${randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

describe("PostgresTaskRepository", () => {
  it("reads summaries as the whole Tasks without their long texts", async () => {
    const projectId = `project-${randomUUID()}`;
    const { id } = await aTask(projectId);

    const whole = (await repository().list()).find((task) => task.id === id);
    const [summary] = await repository().inProject(projectId);

    const {
      description,
      plan: _plan,
      definitionOfDone: _definitionOfDone,
      commitMessage: _commitMessage,
      proposedPipeline: _proposedPipeline,
      ...rest
    } = whole!;
    expect(description).toBe("A long story.");
    expect(summary).toEqual(rest);
    expect(summary).not.toHaveProperty("description");
  });

  it("reads an Experiment's Tasks, which keep its title and no link once it is removed", async () => {
    const experimentId = randomUUID();
    const { id } = await aTask(`project-${randomUUID()}`);
    const fromTry = { experimentId, experimentTitle: "Faster exits", number: 9 };
    await repository().update(id, (task) => ({
      task: { ...task, fromTry },
      event: new TaskTagsChanged(id, []),
    }));
    expect(await repository().fromExperiment(experimentId)).toMatchObject([{ id, fromTry }]);
    expect(await repository().fromExperiment(randomUUID())).toEqual([]);

    await repository().forgetExperiment(experimentId);
    expect(await repository().fromExperiment(experimentId)).toEqual([]);
    expect((await repository().find(id))?.fromTry).toEqual({ ...fromTry, experimentId: undefined });
  });

  it("reads the Tasks made for a purpose, of one Project or of all", async () => {
    const projectId = `project-${randomUUID()}`;
    const otherProjectId = `project-${randomUUID()}`;
    const onboard = await aTask(projectId);
    const otherOnboard = await aTask(otherProjectId);
    const plain = await aTask(projectId);
    for (const { id } of [onboard, otherOnboard]) {
      await database().update(tasks).set({ madeFor: "onboard" }).where(eq(tasks.id, id));
    }

    const inProject = await repository().madeFor("onboard", projectId);
    const everywhere = (await repository().madeFor("onboard")).map(({ id }) => id);

    expect(inProject.map(({ id }) => id)).toEqual([onboard.id]);
    expect(everywhere).toEqual(expect.arrayContaining([onboard.id, otherOnboard.id]));
    expect(everywhere).not.toContain(plain.id);
  });

  it("reads the newest created Tasks a page at a time, archived ones too, none kept off the board", async () => {
    const projectId = `project-${randomUUID()}`;
    const at = new Date("2026-01-01T10:00:00.000Z");
    // Two created at the same moment are told apart by id.
    const [one, other, oldest] = [
      await aTask(projectId),
      await aTask(projectId),
      await aTask(projectId),
    ];
    for (const { id } of [one, other]) await withColumns(id, { createdAt: at });
    await withColumns(oldest.id, { createdAt: new Date(at.getTime() - 1000) });
    await archivedAt(oldest.id, at);
    for (const madeFor of ["onboard", "run-environment-setup"] as const) {
      await withColumns((await aTask(projectId)).id, { madeFor });
    }
    const elsewhere = await aTask(`project-${randomUUID()}`);
    const initiativeId = await anInitiativeId();
    await withColumns(elsewhere.id, { initiativeId });
    const asked = {
      projects: [projectId],
      initiativeId: undefined,
      state: undefined,
      after: undefined,
      limit: 2,
    };
    const read = async (query: object) =>
      idsOf(await repository().newestCreated({ ...asked, ...query }));

    const first = await repository().newestCreated(asked);
    const last = first.at(-1)!;

    expect(idsOf(first)).toEqual([one.id, other.id].toSorted().toReversed());
    expect(await read({ after: { at: last.createdAt, id: last.id } })).toEqual([oldest.id]);
    expect(await read({ state: "dropped" })).toEqual([oldest.id]);
    expect(await read({ initiativeId })).toEqual([]);
    expect(await read({ initiativeId, projects: "all" })).toEqual([elsewhere.id]);
    expect(await read({ projects: [] })).toEqual([]);
  });

  it("reads the Tasks in the states asked for", async () => {
    const { id } = await aTask(`project-${randomUUID()}`);

    const inBacklog = (await repository().inStates(["backlog"])).map((task) => task.id);
    const inPlanning = (await repository().inStates(["planning"])).map((task) => task.id);

    expect(inBacklog).toContain(id);
    expect(inPlanning).not.toContain(id);
  });

  it("reads every Task once in a read scope, and anew after a write", async () => {
    const projectId = `project-${randomUUID()}`;
    const { id } = await aTask(projectId);

    await inReadScope(async () => {
      const [list, summaries] = [
        await repository().list(),
        await repository().summariesIn(["backlog", "planning"]),
      ];
      expect(await repository().list()).toBe(list);
      expect(await repository().summariesIn(["planning", "backlog"])).toBe(summaries);
      expect(await repository().findAll([id])).toBe(await repository().findAll([id, id]));

      const added = await aTask(projectId, "Import button");

      expect((await repository().list()).map((task) => task.id)).toContain(added.id);
      expect((await repository().summariesIn(["backlog"])).map((task) => task.id)).toContain(
        added.id,
      );
    });
  });

  it("lists the board in its order, by priority then the order key's code units, none archived", async () => {
    const projectId = `project-${randomUUID()}`;
    const low = await aTask(projectId, "Low", "low");
    const lower = await aTask(projectId, "Normal a0");
    const upper = await aTask(projectId, "Normal Zz");
    const longer = await aTask(projectId, "Normal Yzz");
    const high = await aTask(projectId, "High", "high");
    const gone = await aTask(projectId, "Archived", "high");
    // Keys are unique on the board. By code units "Yzz…" < "Zz…" < "a0…"; a collation by
    // language would put "a0…" first.
    const unique = randomUUID().replaceAll("-", "").slice(0, 12);
    for (const [{ id }, order] of [
      [low, `Yzz${unique}1`],
      [lower, `a0${unique}`],
      [upper, `Zz${unique}`],
      [longer, `Yzz${unique}`],
      [high, `a0${unique}1`],
      [gone, `Yzz${unique}2`],
    ] as const) {
      await placed(id, order);
    }
    await archivedAt(gone.id, new Date());

    const board = (await repository().onTheBoard()).filter((task) => task.projectId === projectId);
    const sortedInMemory = (await repository().list())
      .filter((task) => task.projectId === projectId && !task.archivedAt)
      .toSorted(boardOrder);

    expect(board.map(({ title }) => title)).toEqual([
      "High",
      "Normal Yzz",
      "Normal Zz",
      "Normal a0",
      "Low",
    ]);
    expect(board.map(({ id }) => id)).toEqual(sortedInMemory.map(({ id }) => id));
    for (const task of board) {
      expect(task).not.toHaveProperty("description");
      expect(task).not.toHaveProperty("plan");
      expect(task).not.toHaveProperty("definitionOfDone");
    }
  });

  it("lists the board's Tasks matching every word, by title or Plan, none archived", async () => {
    const projectId = `project-${randomUUID()}`;
    const word = aWord();
    const other = aWord();
    const byTitle = await aTask(projectId, `Export ${word}`);
    const byPlan = await aTask(projectId, "Import button");
    const both = await aTask(projectId, `Export ${word} ${other}`);
    const gone = await aTask(projectId, `Export ${word}`);
    await aTask(projectId, "Unrelated");
    await database()
      .update(tasks)
      .set({ plan: `Read the ${word.toUpperCase()} file.` })
      .where(eq(tasks.id, byPlan.id));
    await archivedAt(gone.id, new Date());

    expect(new Set(await boardIdsMatching(word))).toEqual(
      new Set([byTitle.id, byPlan.id, both.id]),
    );
    expect(await boardIdsMatching(`${word} ${other.slice(0, 6)}`)).toEqual([both.id]);
    expect(await boardIdsMatching(aWord())).toEqual([]);
  });

  it("lists the archived Tasks alone, the one archived last first", async () => {
    const projectId = `project-${randomUUID()}`;
    const first = await aTask(projectId, "First archived");
    const last = await aTask(projectId, "Last archived");
    const onTheBoard = await aTask(projectId, "On the board");
    await archivedAt(first.id, new Date("2003-01-01T00:00:00Z"));
    await archivedAt(last.id, new Date("2003-01-02T00:00:00Z"));

    const archived = (await repository().archived()).filter((task) => task.projectId === projectId);

    expect(archived.map(({ id }) => id)).toEqual([last.id, first.id]);
    expect(archived[0]).not.toHaveProperty("description");
    expect((await repository().onTheBoard()).map(({ id }) => id)).toContain(onTheBoard.id);
  });

  it("reads a page of archived Tasks, the one that ended last on top and those nothing dates last, counting each state", async () => {
    const projectId = `project-${randomUUID()}`;
    const earlier = await aTask(projectId, "Ended earlier");
    const later = await aTask(projectId, "Ended later");
    const undated = await aTask(projectId, "Ended before its end was kept");
    await archivedAt(earlier.id, new Date("2003-01-01T00:00:00Z"));
    await archivedAt(later.id, new Date("2003-02-01T00:00:00Z"));
    await withColumns(later.id, { state: "done" });
    await archivedAt(undated.id, new Date("2003-03-01T00:00:00Z"));
    await withColumns(undated.id, { endedAt: null });
    const search = { match: undefined, page: 1, projects: [projectId] } as const;

    const every = await repository().archivedPage({ ...search, state: "all" });
    const done = await repository().archivedPage({ ...search, state: "done" });

    expect(idsOf(every.tasks)).toEqual([later.id, earlier.id, undated.id]);
    expect(every.counts).toEqual({ done: 1, dropped: 2 });
    expect(idsOf(done.tasks)).toEqual([later.id]);
    expect(done.counts).toEqual({ done: 1, dropped: 2 });
  });

  it("lists a Project's Tasks on the board in its order, none archived nor of another Project", async () => {
    const projectId = `project-${randomUUID()}`;
    const low = await aTask(projectId, "Low", "low");
    const high = await aTask(projectId, "High", "high");
    const gone = await aTask(projectId, "Archived", "high");
    await aTask(`project-${randomUUID()}`, "Elsewhere", "high");
    await archivedAt(gone.id, new Date());

    const board = await repository().onTheBoardIn(projectId);

    expect(idsOf(board)).toEqual([high.id, low.id]);
    expect(board[0]).not.toHaveProperty("description");
  });

  it("reads a Project's Tasks, archived ones too, and none of another Project", async () => {
    const projectId = `project-${randomUUID()}`;
    const kept = await aTask(projectId);
    const gone = await aTask(projectId);
    await aTask(`project-${randomUUID()}`);
    await archivedAt(gone.id, new Date());

    expect(new Set(idsOf(await repository().inProject(projectId)))).toEqual(
      new Set([kept.id, gone.id]),
    );
  });

  it("reads the Tasks in the states asked for, archived ones too, in the board's order", async () => {
    const projectId = `project-${randomUUID()}`;
    const paused = await aTask(projectId, "Paused", "low");
    const waiting = await aTask(projectId, "Waiting", "high");
    const done = await aTask(projectId, "Done");
    const backlog = await aTask(projectId, "Backlog");
    await withColumns(paused.id, { state: "paused" });
    await withColumns(waiting.id, { state: "waiting-on-you" });
    await archivedAt(done.id, new Date());
    await withColumns(done.id, { state: "done" });

    const read = await repository().summariesIn(["paused", "waiting-on-you", "done"]);
    const ofProject = read.filter((task) => task.projectId === projectId);

    expect(idsOf(ofProject)).toEqual([waiting.id, done.id, paused.id]);
    expect(idsOf(read)).not.toContain(backlog.id);
    expect(ofProject[0]).not.toHaveProperty("description");
  });

  it("reads the finished Tasks still on the board, none archived nor open", async () => {
    const projectId = `project-${randomUUID()}`;
    const done = await aTask(projectId);
    const dropped = await aTask(projectId);
    const archived = await aTask(projectId);
    const open = await aTask(projectId);
    await withColumns(done.id, { state: "done" });
    await withColumns(dropped.id, { state: "dropped" });
    await archivedAt(archived.id, new Date());

    const finished = idsOf(await repository().finishedOnTheBoard());

    expect(finished).toEqual(expect.arrayContaining([done.id, dropped.id]));
    expect(finished).not.toContain(archived.id);
    expect(finished).not.toContain(open.id);
  });

  it("reads the Tasks of the Initiatives asked for", async () => {
    const projectId = `project-${randomUUID()}`;
    const [one, other] = [await anInitiativeId(), await anInitiativeId()];
    const ofOne = await aTask(projectId);
    const ofOther = await aTask(projectId);
    await withColumns(ofOne.id, { initiativeId: one });
    await withColumns(ofOther.id, { initiativeId: other });

    expect(idsOf(await repository().inInitiatives([one]))).toEqual([ofOne.id]);
    expect(new Set(idsOf(await repository().inInitiatives([one, other])))).toEqual(
      new Set([ofOne.id, ofOther.id]),
    );
    expect(await repository().inInitiatives([])).toEqual([]);
  });

  it("counts each Initiative's Tasks by Project and state, in the order their first came", async () => {
    const [web, api] = [`web-${randomUUID()}`, `api-${randomUUID()}`];
    const [one, other] = [await anInitiativeId(), await anInitiativeId()];
    await addedAt(one, web, 5);
    await addedAt(one, api, 2, { state: "dropped", archivedAt: new Date() });
    await addedAt(one, web, 3);
    await addedAt(one, api, 6, { state: "paused", parkedAt: new Date() });
    await addedAt(one, api, 4, { state: "paused" });
    await addedAt(other, web, 1);

    const ofOne = await repository().countedByInitiative([one]);
    const every = await repository().countedByInitiative();

    expect(ofOne).toEqual(
      [
        { projectId: api, state: "dropped", count: 1, firstAddedAt: new Date(2000) },
        { projectId: web, state: "backlog", count: 2, firstAddedAt: new Date(3000) },
        { projectId: api, state: "paused", count: 1, firstAddedAt: new Date(4000) },
        { projectId: api, state: "parked", count: 1, firstAddedAt: new Date(6000) },
      ].map((counted) => ({ initiativeId: one, ...counted })),
    );
    expect(every.filter(({ initiativeId }) => initiativeId === one)).toEqual(ofOne);
    expect(every.map(({ initiativeId }) => initiativeId)).toContain(other);
    expect(await repository().countedByInitiative([])).toEqual([]);
  });

  it("orders Tasks added at the same moment by their ids, counted and by id, as in code", async () => {
    const initiativeId = await anInitiativeId();
    const added = await Promise.all(
      Array.from({ length: 6 }, () => aTask(`project-${randomUUID()}`)),
    );
    for (const { id } of added) {
      await withColumns(id, { initiativeId, createdAt: new Date("2026-11-15T08:00:00Z") });
    }
    const whole = await repository().inInitiatives([initiativeId]);
    const inOrder = tasksByInitiative(whole).get(initiativeId) ?? [];

    const counted = await repository().countedByInitiative([initiativeId]);
    const ids = (await repository().idsByInitiative()).get(initiativeId);

    expect(initiativeProjectIds(counted)).toEqual(initiativeProjectIds(inOrder));
    expect(ids).toEqual(inOrder.map(({ id, projectId }) => ({ id, projectId })));
  });

  it("reads the Publishing Tasks of Initiatives alone", async () => {
    const projectId = `project-${randomUUID()}`;
    const initiativeId = await anInitiativeId();
    const [publishing, other] = [await aTask(projectId), await aTask(projectId)];
    await withColumns(publishing.id, { initiativeId, madeFor: "publishing", state: "ready" });
    await withColumns(other.id, { initiativeId });

    const read = await repository().publishingTasks();

    expect(read.filter((task) => task.initiativeId === initiativeId)).toEqual([
      { initiativeId, projectId, state: "ready", madeFor: "publishing" },
    ]);
  });

  it("weighs for Ready the Tasks on the board as the whole Tasks weigh", async () => {
    const projectId = `project-${randomUUID()}`;
    const blank = await aTask(projectId);
    const written = await aTask(projectId);
    const archived = await aTask(projectId);
    const ready = await aTask(projectId);
    await withColumns(blank.id, { plan: " \n\t\u00a0\u2003\ufeff" });
    await withColumns(written.id, {
      plan: "\n Keep the sort. ",
      planConfirmed: true,
      definitionOfDone: ["The export keeps the sort."],
      pipelineId: "standard",
    });
    await withColumns(archived.id, { archivedAt: new Date() });
    await withColumns(ready.id, { state: "ready" });

    const parts = await repository().readinessPartsIn(["planning", "backlog"]);

    for (const { id } of [blank, written]) {
      const whole = await repository().find(id);
      expect(readinessLinesOf(parts.get(id)!, 0)).toEqual(readinessLines(whole!, 0));
    }
    expect(parts.get(blank.id)?.hasPlan).toBe(false);
    expect(parts.get(written.id)?.hasPlan).toBe(true);
    expect(parts.has(archived.id)).toBe(false);
    expect(parts.has(ready.id)).toBe(false);
  });

  it("reads the Tasks on the Pipelines asked for", async () => {
    const projectId = `project-${randomUUID()}`;
    const [pipeline, other] = [`pipeline-${randomUUID()}`, `pipeline-${randomUUID()}`];
    const onIt = await aTask(projectId);
    const onOther = await aTask(projectId);
    const onNone = await aTask(projectId);
    await withColumns(onIt.id, { pipelineId: pipeline });
    await withColumns(onOther.id, { pipelineId: other });

    expect(idsOf(await repository().onPipelines([pipeline]))).toEqual([onIt.id]);
    const both = idsOf(await repository().onPipelines([pipeline, other]));
    expect(new Set(both)).toEqual(new Set([onIt.id, onOther.id]));
    expect(both).not.toContain(onNone.id);
    expect(await repository().onPipelines([])).toEqual([]);
  });

  it("reads the Tasks a usage window holds Paused, whatever the engine", async () => {
    const projectId = `project-${randomUUID()}`;
    const byWindow = await aTask(projectId);
    const byAlarm = await aTask(projectId);
    await withColumns(byWindow.id, {
      state: "paused",
      pausedBy: "usage-window",
      usageWindowEngineId: `engine-${randomUUID()}`,
      resumesAt: new Date("2030-01-01T00:00:00Z"),
    });
    await withColumns(byAlarm.id, { state: "paused", pausedBy: "alarm" });

    const paused = await repository().pausedByUsageWindow();

    expect(idsOf(paused)).toContain(byWindow.id);
    expect(idsOf(paused)).not.toContain(byAlarm.id);
    expect(paused.find(({ id }) => id === byWindow.id)?.resumesAt).toEqual(
      new Date("2030-01-01T00:00:00Z"),
    );
  });

  it("reads the Tasks naming a Task: waiting for it, resolving it, its Bugs and its Duplicates", async () => {
    const projectId = `project-${randomUUID()}`;
    const named = await aTask(projectId);
    const waiting = await aTask(projectId);
    const resolving = await aTask(projectId);
    const bug = await aTask(projectId);
    const duplicate = await aTask(projectId);
    const unrelated = await aTask(projectId);
    await withColumns(waiting.id, { blockedBy: [unrelated.id, named.id] });
    await withColumns(resolving.id, { madeFor: "resolve-conflicts", resolvesTaskId: named.id });
    await withColumns(bug.id, { causedByTaskId: named.id });
    await withColumns(duplicate.id, {
      state: "dropped",
      dropReason: "duplicate",
      duplicateOfTaskId: named.id,
    });

    expect(new Set(idsOf(await repository().linkedTo(named.id)))).toEqual(
      new Set([waiting.id, resolving.id, bug.id, duplicate.id]),
    );
    expect(await repository().linkedTo("not-a-task")).toEqual([]);
  });

  it("reads every Tag in use once", async () => {
    const projectId = `project-${randomUUID()}`;
    const [tag, other] = [aWord(), aWord()];
    const one = await aTask(projectId);
    const two = await aTask(projectId);
    await withColumns(one.id, { tags: [tag, other] });
    await withColumns(two.id, { tags: [tag] });

    const inUse = await repository().tagsInUse();

    expect(inUse.filter((each) => each === tag || each === other).toSorted()).toEqual(
      [tag, other].toSorted(),
    );
  });
});

/** The `model` column the earlier engine and model kept, which nothing reads any more. */
async function taskModel(id: string): Promise<string | null | undefined> {
  const [row] = await database().select({ model: tasks.model }).from(tasks).where(eq(tasks.id, id));
  return row?.model;
}

async function initiativeModel(id: string): Promise<string | null | undefined> {
  const [row] = await database()
    .select({ model: initiatives.model })
    .from(initiatives)
    .where(eq(initiatives.id, id));
  return row?.model;
}

describe("a Task's and an Initiative's engine override as their rows keep it", () => {
  it("reads a Task's earlier engine and model as an override of the engine alone", async () => {
    const { id } = await aTask(`project-${randomUUID()}`);
    await withColumns(id, { engineId: "claude-code", model: "claude-opus-5-5" });

    expect((await repository().find(id))?.engineOverride).toBe("claude-code");
  });

  it("keeps the model while a save leaves the engine, and clears it as the engine changes", async () => {
    const { id } = await aTask(`project-${randomUUID()}`);
    await withColumns(id, { engineId: "claude-code", model: "claude-opus-5-5" });

    await work.app.get(TaskService).changeTitle(id, "Export button, renamed", ANN_LEE);
    expect(await taskModel(id)).toBe("claude-opus-5-5");

    await repository().update(id, (task) => changeTaskEngine(task, "strata"));
    expect(await taskModel(id)).toBeNull();
    expect((await repository().find(id))?.engineOverride).toBe("strata");
  });

  it("keeps the Task's setting for each person, and none for a Task saved before it", async () => {
    const { id } = await aTask(`project-${randomUUID()}`);
    expect((await repository().find(id))?.peopleEngineSettings).toEqual([]);
    const developer = {
      roleKey: "developer",
      engineSettings: { "claude-code": { model: "claude-haiku-5-5", effort: "low" } },
    } as const;

    await repository().update(id, (task) => changeTaskEngine(task, null, [developer]));

    expect((await repository().find(id))?.peopleEngineSettings).toEqual([developer]);
  });

  it("does the same for an Initiative's", async () => {
    const id = await anInitiativeId();
    await database()
      .update(initiatives)
      .set({ engineId: "claude-code", model: "claude-opus-5-5" })
      .where(eq(initiatives.id, id));
    const initiativeRepository = work.app.get(InitiativeRepository);

    expect((await initiativeRepository.find(id))?.engineOverride).toBe("claude-code");

    await initiativeRepository.update(id, (initiative) => changeInitiativeEngine(initiative, null));
    expect(await initiativeModel(id)).toBeNull();
    expect((await initiativeRepository.find(id))?.engineOverride).toBeNull();
  });
});
