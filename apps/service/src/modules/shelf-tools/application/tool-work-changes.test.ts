import type { INestApplication } from "@nestjs/common";
import {
  SHELF_TOOL_CHANGES_AN_HOUR,
  SHELF_TOOL_STARTS_AN_HOUR,
  shelfToolCallSchema,
} from "@the-office/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import type { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { ScheduleModule } from "../../../platform/schedule/schedule.module.js";
import { PostgresShelfToolRepository } from "../adapters/postgres/postgres-shelf-tool-repository.js";
import { toRecordWorkChange } from "../adapters/http/shelf-tool-work-change-responses.js";
import { ShelfToolRequestAnswered } from "../domain/shelf-tool-events.js";
import { ToolCallRefused } from "../domain/tool-call.js";
import {
  WorkChangeAskedFirst,
  workChangesAnHour,
  type AskedWorkChange,
} from "../domain/tool-work-change.js";
import { OfficeAlarm } from "../ports/office-alarm.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { ToolWorkChangesRepository } from "../ports/tool-work-changes-repository.js";
import {
  A_USER,
  inProjects,
  officeRecordStandIns,
  RECORDS,
  RecordedWorkChanges,
  SwitchedAlarm,
  TOOL_QUESTIONS_PROVIDERS,
  TOOL_SECRETS_PROVIDERS,
} from "../shelf-tools.fixtures.js";
import { toolFilesProviders } from "../tool-files.fixtures.js";
import { ShelfTools } from "./shelf-tools.js";
import { ToolTokens } from "./tool-tokens.js";
import { ToolWorkChanges } from "./tool-work-changes.js";

const ANN = { userId: "user-ann", name: "Ann Lee" };
const BY_CTO = {
  author: { kind: "person", roleKey: "cto" },
  threadId: null,
  rights: {
    web: true,
    anyCommand: true,
    captureIdeas: true,
    createTasks: true,
    changeWork: true,
    moveWork: true,
    readFiles: true,
    writeFiles: true,
    lookAtApps: true,
    closedApps: { status: [], logs: [] },
  },
} as const;
const NOON = new Date(2026, 11, 26, 12);
const DAY_MS = 24 * 60 * 60 * 1000;
const RAISE: AskedWorkChange = {
  record: "change",
  of: "task",
  id: RECORDS.shownTask,
  change: { priority: { from: "normal", to: "high" } },
};
const START: AskedWorkChange = { record: "start", of: "task", id: RECORDS.shownTask };

const office = new RecordedWorkChanges();
const answers: ShelfToolRequestAnswered[] = [];
let app: INestApplication;
let database: FreshTestDatabase;
let tools: ShelfTools;
let changes: ToolWorkChanges;
let repository: ToolWorkChangesRepository;
let schedule: ManualSchedule;

beforeAll(async () => {
  database = await freshTestDatabase();
  const none = undefined;
  ({ app } = await startTestApplication({
    database: { url: database.url },
    imports: [EventsModule, ScheduleModule],
    providers: [
      { provide: ShelfToolRepository, useClass: PostgresShelfToolRepository },
      { provide: OfficeAlarm, useValue: new SwitchedAlarm() },
      ...TOOL_SECRETS_PROVIDERS,
      ...TOOL_QUESTIONS_PROVIDERS,
      ...toolFilesProviders(),
      ...officeRecordStandIns(none, none, none, none, none, none, office),
      ShelfTools,
    ],
  }));
  tools = app.get(ShelfTools);
  changes = app.get(ToolWorkChanges);
  repository = app.get(ToolWorkChangesRepository);
  schedule = app.get(Schedule);
  app.get(EventBus).subscribe(ShelfToolRequestAnswered, (answered) => void answers.push(answered));
});

beforeEach(() => {
  schedule.setTime(NOON);
  office.made.length = 0;
  office.stopped.clear();
  answers.length = 0;
});

afterAll(async () => {
  await app.close();
  await database.drop();
});

async function aTool(setting: "asked" | "allowed"): Promise<string> {
  const declaration = JSON.stringify({
    format: 1,
    page: "index.html",
    access: { "change-work": "To raise what is late.", "start-tasks": "To start what is Ready." },
  });
  const { id } = await tools.create(
    { name: "Release radar", whatItDoes: "Watches releases.", icon: "zap", colour: "green" },
    {
      changed: "Made it.",
      files: {
        write: [
          { path: "tool.json", text: declaration },
          { path: "index.html", text: "<p>Hi</p>" },
        ],
        edit: [],
        remove: [],
      },
    },
    BY_CTO,
  );
  await tools.useReviewed(id, 1, { access: {} }, A_USER);
  for (const key of ["change-work", "start-tasks"] as const) {
    await tools.giveAccess(id, 1, key, setting, A_USER, 10_000);
    await tools.setProjects(id, [key], inProjects("shown"), A_USER);
  }
  return id;
}

function make(toolId: string, asked: AskedWorkChange, openedBy: typeof ANN | null = ANN) {
  return changes.make({ toolId, version: 1, openedBy, causes: ["another-tool"] }, asked);
}

async function askedFirst(toolId: string, asked: AskedWorkChange, openedBy: typeof ANN | null) {
  const answer = await make(toolId, asked, openedBy);
  if (!(answer instanceof WorkChangeAskedFirst)) throw new Error("It wasn't asked first.");
  return answer.id;
}

async function codeOf(work: Promise<unknown>): Promise<string> {
  return work.then(
    () => "done",
    (error: unknown) => {
      if (error instanceof ToolCallRefused) return error.code;
      throw error;
    },
  );
}

async function recordOf(toolId: string) {
  return (await repository.newest(toolId, undefined, 100)).map(toRecordWorkChange);
}

describe("what a tool changes and starts", () => {
  it("makes an allowed change as the tool, which is behind what it causes, and keeps before and after", async () => {
    const id = await aTool("allowed");

    expect(await make(id, RAISE)).toEqual({ id: RECORDS.shownTask });

    expect(office.made).toMatchObject([
      {
        content: { ...RAISE, projectId: "shown" },
        by: { toolId: id, name: "Release radar", version: 1, openedBy: ANN },
        behind: { toolId: id, questionId: null, causes: ["another-tool"] },
      },
    ]);
    expect(await recordOf(id)).toMatchObject([
      { record: "change", state: "made", change: { priority: { from: "normal", to: "high" } } },
    ]);
  });

  it("asks first, makes nothing until the user allows it, and tells the background part alone", async () => {
    const id = await aTool("asked");
    const declined = await askedFirst(id, RAISE, ANN);
    expect(office.made).toEqual([]);
    expect(await codeOf(changes.answer(id, declined, false, ANN))).toBe("asked-and-declined");
    expect(answers).toEqual([]);

    const started = await askedFirst(id, START, null);
    expect(await changes.waitingRequests(id)).toMatchObject([{ id: started, content: START }]);
    expect(await changes.answer(id, started, true, ANN)).toEqual({ id: RECORDS.shownTask });
    expect(await codeOf(changes.answer(id, started, true, ANN))).toBe("asked-and-declined");

    expect(answers).toMatchObject([
      { requestId: started, outcome: { request: "start", about: RECORDS.shownTask } },
    ]);
    expect((await recordOf(id)).map(({ state }) => state).toSorted()).toEqual(["declined", "made"]);
  });

  it("tells null for a background ask declined, and one can't be answered after 7 days", async () => {
    const id = await aTool("asked");
    const declined = await askedFirst(id, { record: "drop", of: "task", id: RAISE.id }, null);
    await codeOf(changes.answer(id, declined, false, ANN));
    expect(answers).toMatchObject([{ outcome: { request: "change", about: null } }]);

    const late = await askedFirst(id, RAISE, null);
    schedule.setTime(new Date(NOON.getTime() + 7 * DAY_MS));
    expect(await changes.waitingRequests(id)).toEqual([]);
    expect(await codeOf(changes.answer(id, late, true, ANN))).toBe("asked-and-declined");
    expect(office.made).toEqual([]);
  });

  it("refuses a Task outside its Projects as one that isn't there, and an empty change", async () => {
    const id = await aTool("allowed");
    expect(await codeOf(make(id, { ...RAISE, id: RECORDS.outsideTask }))).toBe("wrong-call");
    expect(await codeOf(make(id, { ...RAISE, id: "no such\0Task" }))).toBe("wrong-call");
    expect(await codeOf(make(id, { ...RAISE, change: {} }))).toBe("wrong-call");
    expect(await recordOf(id)).toMatchObject([
      { state: "refused", times: 3, title: null, change: null },
    ]);
    expect(office.made).toEqual([]);
  });

  it("refuses what Work refuses, before asking and as the user allows it", async () => {
    const id = await aTool("asked");
    const changedSince = new ToolCallRefused("changed-since", "Changed since the tool read it.");
    office.checkFailure = changedSince;
    expect(await codeOf(make(id, RAISE))).toBe("changed-since");

    const asked = await askedFirst(id, RAISE, null);
    office.failure = changedSince;
    expect(await codeOf(changes.answer(id, asked, true, ANN))).toBe("changed-since");
    expect(answers).toMatchObject([{ outcome: { request: "change", about: null } }]);
    expect((await recordOf(id)).find((entry) => entry.id === asked)).toMatchObject({
      state: "refused",
      answered: { by: "Ann Lee" },
      change: { priority: { to: "high" } },
    });
  });

  it("starts nothing itself under the fire alarm, while a Start the user allows goes to the queue", async () => {
    const id = await aTool("asked");
    const asked = await askedFirst(id, START, null);
    office.stopped.add("start");

    expect(await codeOf(make(id, START))).toBe("alarm");
    expect(await codeOf(make(id, RAISE))).toBe("done");
    await changes.answer(id, asked, true, ANN);
    expect(office.made).toMatchObject([{ content: START }]);
  });

  it("starts nothing once the tool's tokens of the day are used, and goes on changing", async () => {
    const id = await aTool("allowed");
    await make(id, START);
    const tokens = app.get(ToolTokens);
    const usedUp = tokens.isUsedUp.bind(tokens);
    tokens.isUsedUp = () => Promise.resolve(true);
    try {
      expect(await codeOf(make(id, START))).toBe("limit");
      expect(await codeOf(make(id, RAISE))).toBe("done");
    } finally {
      tokens.isUsedUp = usedUp;
    }
  });

  it("limits changes and Starts an hour apart from each other", async () => {
    const id = await aTool("allowed");
    for (let made = 0; made < SHELF_TOOL_STARTS_AN_HOUR; made += 1) await make(id, START);
    expect(await codeOf(make(id, START))).toBe("limit");
    expect(await codeOf(make(id, RAISE))).toBe("done");
    expect(workChangesAnHour("change")).toBe(SHELF_TOOL_CHANGES_AN_HOUR);
    expect(workChangesAnHour("start")).toBe(SHELF_TOOL_STARTS_AN_HOUR);
  });

  it("ends as not known to be done once The Office stopped meanwhile, and is told once", async () => {
    const id = await aTool("asked");
    const asked = await askedFirst(id, RAISE, null);
    // The user's word is kept, and The Office stops before it goes on.
    const oldest = { ofPage: new Date(0), inBackground: new Date(0) };
    await repository.answer(id, asked, oldest, { allow: true, by: ANN, at: NOON });

    await changes.settle();
    await changes.settle();

    expect(office.made).toEqual([]);
    expect(await recordOf(id)).toMatchObject([
      {
        state: "refused",
        answered: { by: "Ann Lee" },
        refusal: expect.stringContaining("The Office stopped before it knew this was done."),
      },
    ]);
    expect(answers).toMatchObject([
      { requestId: asked, outcome: { request: "change", about: null }, occurredAt: NOON },
    ]);
  });

  it("takes no field a tool may not change", () => {
    const call = { call: "change.task", id: RAISE.id, change: { state: { from: "a", to: "b" } } };
    expect(shelfToolCallSchema.safeParse(call).success).toBe(false);
  });
});
