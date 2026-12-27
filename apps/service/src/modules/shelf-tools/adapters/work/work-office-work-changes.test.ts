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
import { FireAlarmService, IdeaService, StartService, TaskService } from "../../../work/index.js";
import { ownProjectsQueue, workModuleForTests } from "../../../work/index.fixtures.js";
import type { WorkChangeContent } from "../../domain/tool-work-change.js";
import type { CreatingTool } from "../../ports/office-creates.js";
import { WorkOfficeWorkChanges } from "./work-office-work-changes.js";

const ANN = { kind: "user", user: { userId: "user-ann", name: "Ann Lee" } } as const;
const RADAR: CreatingTool = {
  toolId: randomUUID(),
  name: "Release radar",
  version: 7,
  openedBy: null,
};

type Task = Awaited<ReturnType<TaskService["read"]>>;

let officeData: string;
let app: INestApplication;
let database: FreshTestDatabase;
let tasks: TaskService;
let ideas: IdeaService;
let changes: WorkOfficeWorkChanges;

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-tool-work-changes-"));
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
  ideas = app.get(IdeaService, { strict: false });
  changes = new WorkOfficeWorkChanges(
    tasks,
    ideas,
    app.get(StartService, { strict: false }),
    app.get(FireAlarmService, { strict: false }),
  );
}, 60_000);

afterAll(async () => {
  await app.close();
  await database.drop();
  await rm(officeData, { recursive: true, force: true });
});

function newTask(): Promise<Task> {
  return tasks.create(
    {
      title: "Update vite",
      description: "",
      projectId: `project-${randomUUID()}`,
      priority: "normal",
    },
    ANN,
  );
}

function renaming({ id, title, projectId }: Task, from = title): WorkChangeContent {
  const change = { title: { from, to: "Update vite to 7.2.5" } };
  return { record: "change", of: "task", id, title, projectId, change };
}

describe("what a tool changes of Work's own records", () => {
  it("changes a Task's fields, and checking the change first saves nothing", async () => {
    const task = await newTask();

    await changes.check(renaming(task), RADAR);
    expect((await tasks.read(task.id)).title).toBe("Update vite");

    await changes.make(renaming(task), RADAR);
    expect((await tasks.read(task.id)).title).toBe("Update vite to 7.2.5");
  });

  it("refuses a field that isn't as the tool read it, and leaves it", async () => {
    const task = await newTask();
    const outdated = renaming(task, "Update Vite");

    await expect(changes.check(outdated, RADAR)).rejects.toMatchObject({ code: "changed-since" });
    await expect(changes.make(outdated, RADAR)).rejects.toMatchObject({ code: "changed-since" });
    expect((await tasks.read(task.id)).title).toBe("Update vite");
  });

  it("drops a Task in Backlog, and refuses one that left it", async () => {
    const { id, title, projectId } = await newTask();
    const drop = { record: "drop", of: "task", id, title, projectId } as const;

    await changes.make(drop, RADAR);
    expect((await tasks.read(id)).state).toBe("dropped");

    const refusal = {
      code: "wrong-call",
      message: expect.stringContaining("only while it is in Backlog"),
    };
    await expect(changes.check(drop, RADAR)).rejects.toMatchObject(refusal);
    await expect(changes.make(drop, RADAR)).rejects.toMatchObject(refusal);
  });

  it("changes and drops a new Idea, and leaves a Dropped one", async () => {
    const { id, title } = await ideas.capture(
      { title: "Try Bun", notes: "", projectId: undefined },
      ANN,
    );
    const idea = { of: "idea", id, title, projectId: null } as const;
    const noting: WorkChangeContent = {
      ...idea,
      record: "change",
      change: { notes: { from: "", to: "It is faster." } },
    };

    await changes.make(noting, RADAR);
    await changes.make({ ...idea, record: "drop" }, RADAR);
    expect(await ideas.read(id)).toMatchObject({ notes: "It is faster.", state: "dropped" });

    await expect(changes.make(noting, RADAR)).rejects.toMatchObject({ code: "wrong-call" });
  });

  it("starts no Task that isn't Ready", async () => {
    const { id, title, projectId } = await newTask();
    const start = { record: "start", of: "task", id, title, projectId } as const;

    await expect(changes.check(start, RADAR)).rejects.toMatchObject({ code: "wrong-call" });
    await expect(changes.make(start, RADAR)).rejects.toMatchObject({ code: "wrong-call" });
    expect((await tasks.read(id)).state).toBe("backlog");
  });
});
