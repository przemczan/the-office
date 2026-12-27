import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { SHELF_TOOL_CREATES_AN_HOUR } from "@the-office/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import type { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { ScheduleModule } from "../../../platform/schedule/schedule.module.js";
import { PostgresBackgroundRepository } from "../adapters/postgres/postgres-background-repository.js";
import { PostgresRefusedSitesRepository } from "../adapters/postgres/postgres-refused-sites-repository.js";
import { PostgresShelfToolRepository } from "../adapters/postgres/postgres-shelf-tool-repository.js";
import { PostgresToolCreatesRepository } from "../adapters/postgres/postgres-tool-creates-repository.js";
import {
  ShelfToolCreateLimitReached,
  ShelfToolRequestAnswered,
} from "../domain/shelf-tool-events.js";
import { ToolCallRefused, type ToolCallRefusalCode } from "../domain/tool-call.js";
import { CreateAskedFirst, CREATES_AN_HOUR, type CreateContent } from "../domain/tool-create.js";
import { OfficeAlarm } from "../ports/office-alarm.js";
import { BackgroundRepository } from "../ports/background-repository.js";
import { OfficeWork } from "../ports/office-records.js";
import { RefusedSitesRepository } from "../ports/refused-sites-repository.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { ToolCreatesRepository } from "../ports/tool-creates-repository.js";
import {
  A_USER,
  inProjects,
  officeRecordStandIns,
  pickedForAll,
  RecordedCreates,
  RECORDS,
  SwitchedAlarm,
  TOOL_QUESTIONS_PROVIDERS,
  TOOL_SECRETS_PROVIDERS,
} from "../shelf-tools.fixtures.js";
import { toolFilesProviders } from "../tool-files.fixtures.js";
import { ShelfTools } from "./shelf-tools.js";
import { REFUSED_CREATES_SWEEP, ToolCreates } from "./tool-creates.js";
import { ToolRecord } from "./tool-record.js";
import { PostgresToolNotificationsRepository } from "../adapters/postgres/postgres-tool-notifications-repository.js";
import { ToolNotificationsRepository } from "../ports/tool-notifications-repository.js";
import { ToolNotifications } from "./tool-notifications.js";

const ANN = { userId: "user-ann", name: "Ann Lee" };
const BEN = { userId: "user-ben", name: "Ben Oak" };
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
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const TASK: CreateContent = {
  record: "task",
  title: "Update Vite",
  description: "Version 9 is out.",
  projectId: "shown",
  priority: "normal",
  kind: "chore",
  tags: [],
};
const IDEA: CreateContent = { record: "idea", title: "Try it", notes: "", projectId: null };

const office = new RecordedCreates();
const limitsTold: string[] = [];
let app: INestApplication;
let database: FreshTestDatabase;
let tools: ShelfTools;
let creates: ToolCreates;
let schedule: ManualSchedule;

beforeAll(async () => {
  database = await freshTestDatabase();
  ({ app } = await startTestApplication({
    database: { url: database.url },
    imports: [EventsModule, ScheduleModule],
    providers: [
      { provide: ShelfToolRepository, useClass: PostgresShelfToolRepository },
      { provide: ToolCreatesRepository, useClass: PostgresToolCreatesRepository },
      { provide: RefusedSitesRepository, useClass: PostgresRefusedSitesRepository },
      ...TOOL_SECRETS_PROVIDERS,
      ...TOOL_QUESTIONS_PROVIDERS,
      ...toolFilesProviders(),
      { provide: BackgroundRepository, useClass: PostgresBackgroundRepository },
      ...officeRecordStandIns(undefined, office),
      { provide: OfficeAlarm, useValue: new SwitchedAlarm() },
      ShelfTools,
      ToolCreates,
      { provide: ToolNotificationsRepository, useClass: PostgresToolNotificationsRepository },
      ToolNotifications,
      ToolRecord,
    ],
  }));
  tools = app.get(ShelfTools);
  creates = app.get(ToolCreates);
  schedule = app.get(Schedule);
  app.get(EventBus).subscribe(ShelfToolCreateLimitReached, ({ toolId }) => {
    limitsTold.push(toolId);
  });
});

beforeEach(() => {
  office.made.length = 0;
  office.alarm = false;
});

afterAll(async () => {
  await app.close();
  await database.drop();
});

/** A tool that asks to create both, with `setting` for each; undefined leaves them off. */
async function aTool(setting?: "asked" | "allowed"): Promise<string> {
  const asked = { "create-ideas": "To note it.", "create-tasks": "To plan it." };
  const declaration = JSON.stringify({ format: 1, page: "index.html", access: asked });
  const { id } = await tools.create(
    { name: "Release radar", whatItDoes: "Watches.", icon: "radar", colour: "green" },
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
  const access = setting ? { "create-ideas": setting, "create-tasks": setting } : {};
  await tools.useReviewed(id, 1, { access, projects: pickedForAll(access) }, A_USER);
  return id;
}

function create(toolId: string, content: CreateContent = TASK) {
  return creates.create({ toolId, version: 1, openedBy: ANN, causes: [] }, content);
}

async function ask(toolId: string, content?: CreateContent): Promise<string> {
  const asked = await create(toolId, content);
  if (!(asked instanceof CreateAskedFirst)) throw new Error("It wasn't asked first.");
  return asked.id;
}

async function codeOf(work: Promise<unknown>): Promise<ToolCallRefusalCode | undefined> {
  try {
    await work;
    return undefined;
  } catch (error) {
    if (error instanceof ToolCallRefused) return error.code;
    throw error;
  }
}

async function recordOf(toolId: string) {
  const { entries } = await app.get(ToolRecord).page(toolId, undefined);
  return entries.flatMap((entry) => (entry.kind === "create" ? [entry.create] : []));
}

describe("what a tool creates", { timeout: 30_000 }, () => {
  it("is refused without the access, and the record counts the tries", async () => {
    const id = await aTool();

    expect(await codeOf(create(id))).toBe("not-allowed");
    expect(await codeOf(create(id))).toBe("not-allowed");

    expect(office.made).toEqual([]);
    expect(await recordOf(id)).toMatchObject([
      { state: "refused", title: "Update Vite", times: 2, recordId: null, openedBy: ANN },
    ]);
  });

  it("is made by Work in the tool's name once allowed, and is in the tool's record", async () => {
    const id = await aTool("allowed");

    const made = await create(id);

    const by = { toolId: id, name: "Release radar", version: 1, openedBy: ANN };
    expect(office.made).toEqual([{ content: TASK, recordId: (made as { id: string }).id, by }]);
    expect(await recordOf(id)).toMatchObject([
      { state: "created", record: "task", recordId: office.made[0]?.recordId, answered: null },
    ]);
  });

  it("waits for the user when they are asked first, and is made once, on their word", async () => {
    const id = await aTool("asked");
    const createId = await ask(id);
    expect(office.made).toEqual([]);
    expect(await recordOf(id)).toMatchObject([{ state: "asked", recordId: null }]);

    const made = await creates.answer(id, createId, true, BEN);

    expect(await codeOf(creates.answer(id, createId, true, BEN))).toBe("asked-and-declined");
    expect(office.made).toMatchObject([
      { content: TASK, recordId: made.id, by: { openedBy: ANN } },
    ]);
    expect(await recordOf(id)).toMatchObject([
      { state: "created", recordId: made.id, answered: { by: BEN } },
    ]);
  });

  it("keeps text cut in half a character, or with a NUL, asked first or refused", async () => {
    const cut = { ...TASK, title: "Up\0date", description: "Out now \uD83D", tags: ["\uD83D"] };
    const toolId = await aTool("asked");

    const asked = await create(toolId, cut);
    expect(asked instanceof CreateAskedFirst && asked.content).toMatchObject({
      title: "Up\uFFFDdate",
      description: "Out now \uFFFD",
      tags: ["\uFFFD"],
    });
    expect(await codeOf(create(toolId, { ...cut, projectId: "\0" }))).toBe("wrong-call");
    expect(await recordOf(toolId)).toHaveLength(2);
  });

  it("isn't made when the user says no, or answers a day late", async () => {
    const id = await aTool("asked");
    const declined = await ask(id, IDEA);
    expect(await codeOf(creates.answer(id, declined, false, ANN))).toBe("asked-and-declined");
    const late = await ask(id);
    await schedule.advanceBy(DAY_MS);
    expect(await codeOf(creates.answer(id, late, true, ANN))).toBe("asked-and-declined");

    expect(office.made).toEqual([]);
    expect(await recordOf(id)).toMatchObject([{ state: "asked" }, { state: "declined" }]);
  });

  it("is checked again when the user allows it, as access may be gone by then", async () => {
    const id = await aTool("asked");
    const createId = await ask(id);
    await tools.takeBackAccess(id, "create-tasks");

    expect(await codeOf(creates.answer(id, createId, true, ANN))).toBe("not-allowed");

    expect(office.made).toEqual([]);
    expect(await recordOf(id)).toMatchObject([{ state: "refused", recordId: null, times: 1 }]);

    // What the tool asks for next never takes over the entry with the user's answer.
    expect(await codeOf(create(id, { ...TASK, title: "Another" }))).toBe("not-allowed");
    expect(await recordOf(id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: "Update Vite", times: 1, answered: expect.anything() }),
        expect.objectContaining({ title: "Another", times: 1, answered: null }),
      ]),
    );
  });

  it("stops at the limit an hour, those asked first included, and tells of it once", async () => {
    expect(CREATES_AN_HOUR).toBe(SHELF_TOOL_CREATES_AN_HOUR);
    const id = await aTool("asked");
    for (let made = 0; made < CREATES_AN_HOUR - 1; made += 1) await create(id);
    const lastTwo = await Promise.all([codeOf(create(id)), codeOf(create(id, IDEA))]);
    expect(lastTwo).toEqual(expect.arrayContaining([undefined, "limit"]));
    expect(await codeOf(create(id))).toBe("limit");
    expect(await codeOf(create(id, IDEA))).toBe("limit");
    expect(limitsTold).toEqual([id]);

    await schedule.advanceBy(HOUR_MS);
    expect(await codeOf(create(id))).toBeUndefined();
  });

  it("is refused while the fire alarm is on ASAP, and when the call itself is wrong", async () => {
    const id = await aTool("allowed");
    expect(await codeOf(create(id, { ...TASK, title: " " }))).toBe("wrong-call");
    expect(await codeOf(create(id, { ...TASK, projectId: "nowhere" }))).toBe("wrong-call");
    office.alarm = true;
    expect(await codeOf(create(id))).toBe("alarm");
    expect(office.made).toEqual([]);
  });

  it("stays in the Projects chosen for the tool, and one outside answers as an unknown one", async () => {
    const id = await aTool("allowed");
    await tools.setProjects(id, ["create-ideas", "create-tasks"], inProjects("shown"), A_USER);

    await expect(create(id, { ...TASK, projectId: "outside" })).rejects.toThrow(
      /^There is no Project "outside"\.$/,
    );
    expect(await codeOf(create(id, IDEA))).toBe("wrong-call");
    expect(await codeOf(create(id))).toBeUndefined();
  });

  it("isn't in the record as made when Work couldn't make it", async () => {
    const id = await aTool("allowed");
    office.failure = new Error("The database is down.");

    await expect(create(id)).rejects.toThrow("The database is down.");

    expect(await recordOf(id)).toMatchObject([{ state: "refused", recordId: null }]);
  });

  it("ends as made only when Work has it, once The Office stopped meanwhile, and is told once", async () => {
    const told: ShelfToolRequestAnswered[] = [];
    let isListening = false;
    const stop = app.get(EventBus).subscribe(ShelfToolRequestAnswered, (answered) => {
      if (!isListening) throw new Error("The event wasn't kept.");
      told.push(answered);
    });
    const id = await aTool("asked");
    const inBackground = { toolId: id, version: 1, openedBy: null, causes: [] };
    const askInBackground = async () => {
      const asked = await creates.create(inBackground, TASK);
      if (!(asked instanceof CreateAskedFirst)) throw new Error("It wasn't asked first.");
      return asked.id;
    };
    const [lost, made, declined] = [
      await askInBackground(),
      await askInBackground(),
      await askInBackground(),
    ];
    const at = schedule.now();
    const oldest = { ofPage: new Date(0), inBackground: new Date(0) };
    // The user's word is kept, and The Office stops before it goes on.
    const repository = app.get(ToolCreatesRepository);
    const answer = (createId: string, recordId: string) =>
      repository.answer(id, createId, oldest, { recordId, by: BEN, at });
    await answer(lost, randomUUID());
    await answer(made, RECORDS.shownTask);
    expect(await app.get(OfficeWork).task(RECORDS.shownTask)).toBeDefined();
    // Told to a handler that fails, the answer isn't taken as told.
    expect(await codeOf(creates.answer(id, declined, false, BEN))).toBe("asked-and-declined");

    isListening = true;
    await creates.settle();
    await creates.settle();
    stop();

    expect(office.made).toEqual([]);
    const states = new Map((await recordOf(id)).map((entry) => [entry.id, entry]));
    expect(states.get(lost)).toMatchObject({
      state: "refused",
      recordId: null,
      refusal: "The Office stopped before the Task was created.",
      answered: { by: BEN },
    });
    expect(states.get(made)).toMatchObject({ state: "created", recordId: RECORDS.shownTask });
    expect(new Map(told.map(({ requestId, outcome }) => [requestId, outcome]))).toEqual(
      new Map([
        [lost, { request: "create", created: null }],
        [made, { request: "create", created: RECORDS.shownTask }],
        [declined, { request: "create", created: null }],
      ]),
    );
    expect(told).toHaveLength(3);
  });

  it("is kept as long as the tool, but a refusal for 90 days", async () => {
    const id = await aTool("allowed");
    await create(id);
    await codeOf(create(id, { ...TASK, title: "" }));
    await schedule.advanceBy(91 * DAY_MS);
    await schedule.runDaily(REFUSED_CREATES_SWEEP);

    expect(await recordOf(id)).toMatchObject([{ state: "created" }]);
  });
});
