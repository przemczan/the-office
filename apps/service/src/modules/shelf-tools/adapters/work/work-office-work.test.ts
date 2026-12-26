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
  IdeaService,
  InitiativeService,
  RoadmapService,
  TaskService,
  WaitService,
} from "../../../work/index.js";
import { ownProjectsQueue, workModuleForTests } from "../../../work/index.fixtures.js";
import { OfficeReads } from "../../application/office-reads.js";
import type { OfficeRead } from "../../domain/office-read.js";
import { officeRecords } from "../../shelf-tools.fixtures.js";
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

function read(call: OfficeRead, projects: readonly string[] | null): Promise<unknown> {
  return reads.answer(call, projects);
}

/** The items of every Roadmap, each with its state. */
async function itemStates(projects: readonly string[] | null): Promise<Map<string, string>> {
  const answer = (await read({ call: "read.roadmaps" }, projects)) as {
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

    expect(await read({ call: "read.tasks", project: "shown" }, null)).toEqual({
      tasks: [line],
      next: null,
    });
    expect(await read({ call: "read.task", id }, ["shown"])).toEqual({
      task: { ...line, description: "As CSV.", plan: "", definitionOfDone: [] },
    });
    expect(await read({ call: "read.task", id }, ["outside"])).toEqual({ task: null });
    expect(await read({ call: "read.task", id: randomUUID() }, null)).toEqual({ task: null });
    expect(await read({ call: "read.tasks" }, ["outside"])).toEqual({ tasks: [], next: null });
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

    expect(await read({ call: "read.initiatives" }, ["shown"])).toEqual({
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
    expect(await read({ call: "read.ideas" }, ["shown"])).toEqual({
      ideas: [{ id: idea.id, title: "XML", notes: "", state: "new", projectId: "shown" }],
    });
    expect(await itemStates(["shown"])).toEqual(
      new Map([
        [initiative.id, "shaping"],
        [idea.id, "ready-to-shape"],
      ]),
    );
    expect((await itemStates(null)).get(idea.id)).toBe("waiting");
    expect((await itemStates(["elsewhere"])).size).toBe(0);
  });
});
