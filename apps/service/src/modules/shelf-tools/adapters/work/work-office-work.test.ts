import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../../test/test-database.js";
import { EventsModule } from "../../../../platform/events/events.module.js";
import { OfficeDataModule } from "../../../../platform/office-data/office-data.module.js";
import { TelemetryModule } from "../../../../platform/telemetry/telemetry.module.js";
import { EventStreamModule } from "../../../../platform/websocket/event-stream.module.js";
import {
  FireAlarmService,
  IdeaService,
  InitiativeService,
  RoadmapService,
  TaskService,
  WaitService,
} from "../../../work/index.js";
import { ownProjectsQueue, workModuleForTests } from "../../../work/index.fixtures.js";
import { OfficeReads } from "../../application/office-reads.js";
import type { RowProjects } from "../../domain/row-projects.js";
import type { OfficeRead } from "../../domain/office-read.js";
import { EVERYWHERE, inProjects, officeRecords } from "../../shelf-tools.fixtures.js";
import { WorkOfficeCreates } from "./work-office-creates.js";
import { WorkOfficeWork } from "./work-office-work.js";

const ANN = { kind: "user", user: { userId: "user-ann", name: "Ann Lee" } } as const;

const NEW_TASK = { priority: "normal", description: "" } as const;

let officeData: string;
let app: INestApplication;
let database: FreshTestDatabase;
let tasks: TaskService;
let initiatives: InitiativeService;
let roadmaps: RoadmapService;
let ideas: IdeaService;
let reads: OfficeReads;

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-tool-reads-"));
  database = await freshTestDatabase();
  ({ app } = await startTestApplication({
    database: { url: database.url },
    overrides: [ownProjectsQueue()],
    imports: [
      EventsModule,
      EventStreamModule,
      TelemetryModule,
      OfficeDataModule.forRoot(officeData),
      workModuleForTests(),
    ],
  }));
  tasks = app.get(TaskService, { strict: false });
  initiatives = app.get(InitiativeService, { strict: false });
  roadmaps = app.get(RoadmapService, { strict: false });
  ideas = app.get(IdeaService, { strict: false });
  const { projects, stats } = officeRecords();
  const work = new WorkOfficeWork(tasks, initiatives, roadmaps, ideas);
  reads = new OfficeReads(projects, work, stats);
}, 60_000);

afterAll(async () => {
  await app.close();
  await database.drop();
  await rm(officeData, { recursive: true, force: true });
});

function read(call: OfficeRead, picked: RowProjects): Promise<unknown> {
  return reads.answer(call, picked);
}

/** The items of every Roadmap, each with its state. */
async function itemStates(picked: RowProjects): Promise<Map<string, string>> {
  const answer = (await read({ call: "read.roadmaps" }, picked)) as {
    roadmaps: { items: { id: string; state: string }[] }[];
  };
  return new Map(answer.roadmaps.flatMap(({ items }) => items.map(({ id, state }) => [id, state])));
}

describe("what a tool reads of Work's own records", { timeout: 30_000 }, () => {
  it("is a Task with its long texts, and nothing of one outside its Projects", async () => {
    const { id, createdAt } = await tasks.create(
      { ...NEW_TASK, title: "Export", projectId: "shown", description: "As CSV." },
      ANN,
    );
    const line = {
      id,
      title: "Export",
      kind: "feature",
      state: "backlog",
      priority: "normal",
      tags: [],
      projectId: "shown",
      initiativeId: null,
      createdAt,
      endedAt: null,
    };

    expect(await read({ call: "read.tasks", project: "shown" }, EVERYWHERE)).toEqual({
      tasks: [line],
      next: null,
    });
    expect(await read({ call: "read.task", id }, inProjects("shown"))).toEqual({
      task: { ...line, description: "As CSV.", plan: "", definitionOfDone: [] },
    });
    expect(await read({ call: "read.task", id }, inProjects("outside"))).toEqual({ task: null });
    expect(await read({ call: "read.task", id: randomUUID() }, EVERYWHERE)).toEqual({ task: null });
    expect(await read({ call: "read.tasks" }, inProjects("outside"))).toEqual({
      tasks: [],
      next: null,
    });
  });

  it("is an Initiative, its Roadmap and the Ideas narrowed to its Projects", async () => {
    const { initiative } = await initiatives.create(
      { name: "Exports", outcome: "Any format." },
      ANN,
    );
    const inShown = { ...NEW_TASK, title: "CSV", projectId: "shown" };
    const inside = await initiatives.addTask(initiative.id, inShown, [], ANN);
    await initiatives.addTask(
      initiative.id,
      { ...NEW_TASK, title: "PDF", projectId: "outside" },
      [],
      ANN,
    );
    const idea = await ideas.capture({ title: "XML", notes: "", projectId: "shown" }, ANN);
    const outside = await ideas.capture({ title: "Fax", notes: "", projectId: "outside" }, ANN);
    await ideas.capture({ title: "Office-wide", notes: "", projectId: undefined }, ANN);
    const { roadmap } = await roadmaps.create(
      { name: "2027", goal: "Grow.", projectIds: ["shown", "outside"] },
      ANN,
    );
    for (const { id } of [initiative, idea, outside]) await roadmaps.addItem(roadmap.id, id, ANN);
    await app.get(WaitService, { strict: false }).addWait(idea.id, outside.id, ANN);

    expect(await read({ call: "read.initiatives" }, inProjects("shown"))).toEqual({
      initiatives: [
        {
          id: initiative.id,
          name: "Exports",
          state: "shaping",
          outcome: "Any format.",
          projectIds: ["shown"],
          taskIds: [inside.id],
        },
      ],
    });
    expect(await read({ call: "read.ideas" }, inProjects("shown"))).toEqual({
      ideas: [{ id: idea.id, title: "XML", notes: "", state: "new", projectId: "shown" }],
    });
    expect(await itemStates(inProjects("shown"))).toEqual(
      new Map([
        [initiative.id, "shaping"],
        [idea.id, "ready-to-shape"],
      ]),
    );
    expect((await itemStates(EVERYWHERE)).get(idea.id)).toBe("waiting");
    expect((await itemStates(inProjects("elsewhere"))).size).toBe(0);
  });
});

function creates(): WorkOfficeCreates {
  return new WorkOfficeCreates(tasks, ideas, app.get(FireAlarmService, { strict: false }));
}

describe("what a tool creates in Work", { timeout: 30_000 }, () => {
  const by = { toolId: randomUUID(), name: "Radar", version: 2, openedBy: ANN.user };
  const creator = {
    kind: "tool",
    tool: { toolId: by.toolId, name: "Radar", version: 2 },
    openedBy: ANN.user,
  };
  const idea = { record: "idea", title: "Try it", notes: "Soon.", projectId: null } as const;
  const newTask = {
    record: "task",
    title: "Update Vite",
    description: "Version 9 is out.",
    projectId: "the-office",
    priority: "low",
    kind: "chore",
    tags: ["Web"],
  } as const;

  it("comes out as New Task and an Idea's capture make one, under the tool's name", async () => {
    const [ideaId, taskId] = [randomUUID(), randomUUID()];
    await creates().create(idea, ideaId, by);
    await creates().create(newTask, taskId, by);

    expect((await ideas.list()).find(({ id }) => id === ideaId)).toMatchObject({
      title: "Try it",
      state: "new",
      projectId: undefined,
      capturedBy: creator,
    });
    expect(await tasks.find(taskId)).toMatchObject({
      state: "backlog",
      kind: "chore",
      tags: ["web"],
      createdBy: creator,
    });
  });

  it("is refused by Work's own rules, in the words a user reads", async () => {
    expect(creates().problems({ ...newTask, title: " " })).not.toEqual([]);
    expect(creates().problems(newTask)).toEqual([]);
    await expect(
      creates().create({ ...newTask, title: " " }, randomUUID(), by),
    ).rejects.toMatchObject({ name: "ToolCallRefused", code: "wrong-call" });
  });

  it("stops under the fire alarm sounded ASAP alone", async () => {
    const alarm = app.get(FireAlarmService, { strict: false });
    await alarm.sound("after-stages");
    expect(await creates().isStoppedByAlarm()).toBe(false);
    await alarm.sound("asap");
    expect(await creates().isStoppedByAlarm()).toBe(true);
  });
});
