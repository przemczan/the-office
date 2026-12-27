import type { INestApplication } from "@nestjs/common";
import {
  SHELF_TOOL_MATERIAL_MAX_LENGTH,
  SHELF_TOOL_QUESTION_MAX_LENGTH,
  SHELF_TOOL_QUESTIONS_AN_HOUR,
} from "@the-office/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import type { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { ScheduleModule } from "../../../platform/schedule/schedule.module.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { PostgresBackgroundRepository } from "../adapters/postgres/postgres-background-repository.js";
import { PostgresRefusedSitesRepository } from "../adapters/postgres/postgres-refused-sites-repository.js";
import { PostgresShelfToolRepository } from "../adapters/postgres/postgres-shelf-tool-repository.js";
import { PostgresToolCreatesRepository } from "../adapters/postgres/postgres-tool-creates-repository.js";
import { PostgresToolNotificationsRepository } from "../adapters/postgres/postgres-tool-notifications-repository.js";
import {
  ShelfToolQuestionAnswered,
  ShelfToolTokenLimitRaised,
  ShelfToolRecordChanged,
  ShelfToolTokenLimitReached,
} from "../domain/shelf-tool-events.js";
import { ToolCallRefused, type ToolCallRefusalCode } from "../domain/tool-call.js";
import {
  MATERIAL_LENGTH,
  QuestionAskedFirst,
  QUESTION_LENGTH,
  QUESTIONS_AN_HOUR,
} from "../domain/tool-question.js";
import { BackgroundRepository } from "../ports/background-repository.js";
import { OfficeAlarm } from "../ports/office-alarm.js";
import { RefusedSitesRepository } from "../ports/refused-sites-repository.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import { ToolCreatesRepository } from "../ports/tool-creates-repository.js";
import { ToolNotificationsRepository } from "../ports/tool-notifications-repository.js";
import {
  A_USER,
  officeRecordStandIns,
  RecordedPeople,
  SwitchedAlarm,
  TOOL_QUESTIONS_PROVIDERS,
  TOOL_SECRETS_PROVIDERS,
} from "../shelf-tools.fixtures.js";
import { toolFilesProviders } from "../tool-files.fixtures.js";
import { ShelfTools } from "./shelf-tools.js";
import type { ToolCreates } from "./tool-creates.js";
import type { ToolWorkChanges } from "./tool-work-changes.js";
import { OLD_QUESTIONS_SWEEP, ToolQuestions, type AskedQuestion } from "./tool-questions.js";
import { ToolRecord } from "./tool-record.js";
import { ToolRequests } from "./tool-requests.js";
import { ToolTokens } from "./tool-tokens.js";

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
const ASKED: AskedQuestion = { person: "cto", question: "Sum up the day.", material: "Two Tasks." };
const NOON = new Date(2026, 11, 26, 12);

const people = new RecordedPeople();
const alarm = new SwitchedAlarm();
const told: ShelfToolQuestionAnswered[] = [];
const limitsTold: ShelfToolTokenLimitReached[] = [];
const recordsChanged: string[] = [];
const limitsRaised: string[] = [];
let app: INestApplication;
let database: FreshTestDatabase;
let tools: ShelfTools;
let questions: ToolQuestions;
let schedule: ManualSchedule;

function start(isTestInstance = false) {
  return startTestApplication({
    database: { url: database.url },
    imports: [EventsModule, ScheduleModule],
    providers: [
      { provide: ShelfToolRepository, useClass: PostgresShelfToolRepository },
      { provide: ToolCreatesRepository, useClass: PostgresToolCreatesRepository },
      { provide: RefusedSitesRepository, useClass: PostgresRefusedSitesRepository },
      { provide: BackgroundRepository, useClass: PostgresBackgroundRepository },
      { provide: ToolNotificationsRepository, useClass: PostgresToolNotificationsRepository },
      { provide: OfficeAlarm, useValue: alarm },
      { provide: OfficeTestInstance, useValue: new OfficeTestInstance(isTestInstance) },
      ...TOOL_SECRETS_PROVIDERS,
      ...TOOL_QUESTIONS_PROVIDERS,
      ...toolFilesProviders(),
      ...officeRecordStandIns(undefined, undefined, undefined, undefined, people),
      ShelfTools,
      ToolRecord,
    ],
  });
}

beforeAll(async () => {
  database = await freshTestDatabase();
  ({ app } = await start());
  tools = app.get(ShelfTools);
  questions = app.get(ToolQuestions);
  schedule = app.get(Schedule);
  const events = app.get(EventBus);
  events.subscribe(ShelfToolQuestionAnswered, (event) => void told.push(event));
  events.subscribe(ShelfToolRecordChanged, ({ toolId }) => void recordsChanged.push(toolId));
  events.subscribe(ShelfToolTokenLimitReached, (event) => void limitsTold.push(event));
  events.subscribe(ShelfToolTokenLimitRaised, ({ toolId }) => void limitsRaised.push(toolId));
});

beforeEach(() => {
  schedule.setTime(NOON);
  alarm.on = false;
  people.asked.length = 0;
  told.length = 0;
  limitsTold.length = 0;
  limitsRaised.length = 0;
});

afterAll(async () => {
  await app.close();
  await database.drop();
});

/** A tool that may ask the CTO; without a setting it is Off, and `picked` empty picks nobody. */
async function aTool(setting?: "asked" | "allowed", picked = ["cto"]): Promise<string> {
  const declaration = JSON.stringify({
    format: 1,
    page: "index.html",
    access: { "ask-people": "To sum up the day." },
    sites: {},
  });
  const { id } = await tools.create(
    { name: "Morning report", whatItDoes: "Sums up.", icon: "zap", colour: "green" },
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
  if (setting) {
    await tools.giveAccess(id, 1, "ask-people", setting, A_USER, 10_000);
    await tools.setPeople(id, "ask-people", picked, A_USER);
  }
  return id;
}

function ask(
  toolId: string,
  asked: Partial<AskedQuestion> = {},
  openedBy: typeof ANN | null = ANN,
) {
  const source = { toolId, version: 1, openedBy, causes: ["tool-before"] };
  return questions.ask(source, { ...ASKED, ...asked });
}

async function askedFirst(toolId: string, openedBy: typeof ANN | null = ANN): Promise<string> {
  const asked = await ask(toolId, {}, openedBy);
  if (!(asked instanceof QuestionAskedFirst)) throw new Error("It wasn't asked first.");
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
  return entries.flatMap((entry) => (entry.kind === "question" ? [entry.question] : []));
}

/** Has the question use the tokens, as its Thread's turn would. */
function use(toolId: string, questionId: string, tokens: number): Promise<void> {
  const threadId = people.asked.find(({ question }) => question.id === questionId)!.threadId;
  return app.get(ToolTokens).count(
    {
      threadId,
      startedAt: schedule.now(),
      source: { kind: "question", toolId, id: questionId },
      endedTurns: tokens,
      soFar: tokens,
    },
    schedule.now(),
    true,
  );
}

describe("a question a tool puts to a person", { timeout: 60_000 }, () => {
  it("opens a Thread at once when allowed, and is in the record as it goes", async () => {
    const id = await aTool("allowed");

    const { id: questionId } = await ask(id);

    const [put] = people.asked;
    expect(put?.question).toEqual({
      id: questionId,
      toolId: id,
      toolName: "Morning report",
      version: 1,
      roleKey: "cto",
      inBackground: false,
      question: ASKED.question,
      material: ASKED.material,
    });
    const entry = {
      id: questionId,
      person: { roleKey: "cto", name: "Andy" },
      question: ASKED.question,
      threadId: put?.threadId,
      openedBy: ANN,
      allowed: null,
    };
    expect(await recordOf(id)).toMatchObject([{ ...entry, state: "answering", tokens: 0 }]);

    await use(id, questionId, 1_200);
    await questions.ended(questionId, { outcome: "answered", answer: "All well." }, NOON);
    expect(await recordOf(id)).toMatchObject([{ ...entry, state: "answered", tokens: 1_200 }]);
    expect(told).toMatchObject([
      { toolId: id, questionId, byPage: true, causes: ["tool-before"], occurredAt: NOON },
    ]);
    expect(told[0]?.ending).toEqual({ outcome: "answered", answer: "All well." });

    // What is written later never ends it again, and its Thread may go.
    await questions.ended(questionId, { outcome: "failed" }, NOON);
    await questions.threadDeleted(questionId);
    expect(told).toHaveLength(1);
    expect(await recordOf(id)).toMatchObject([{ state: "answered", threadId: null }]);
  });

  it("is checked in order: access, people, the alarm, a test instance, its length", async () => {
    expect([QUESTIONS_AN_HOUR, QUESTION_LENGTH, MATERIAL_LENGTH]).toEqual([
      SHELF_TOOL_QUESTIONS_AN_HOUR,
      SHELF_TOOL_QUESTION_MAX_LENGTH,
      SHELF_TOOL_MATERIAL_MAX_LENGTH,
    ]);
    const tooLong = { question: "x".repeat(QUESTION_LENGTH + 1) };
    alarm.on = true;
    expect(await codeOf(ask(await aTool(), tooLong))).toBe("not-allowed");
    expect(await codeOf(ask(await aTool("allowed", []), tooLong))).toBe("no-people");
    const hired = people.people;
    people.people = [...hired, { roleKey: "gone", name: "Gus" }];
    const id = await aTool("allowed", ["cto", "gone"]);
    people.people = hired;
    for (const person of ["developer", "gone", "nobody\0"]) {
      expect(await codeOf(ask(id, { ...tooLong, person }))).toBe("not-available");
    }
    expect(await codeOf(ask(id, tooLong))).toBe("alarm");
    alarm.on = false;
    expect(await codeOf(ask(id, tooLong))).toBe("limit");
    expect(await codeOf(ask(id, { material: "x".repeat(MATERIAL_LENGTH + 1) }))).toBe("limit");
    expect(await codeOf(ask(id, { question: " " }))).toBe("wrong-call");
    expect(people.asked).toEqual([]);

    // Refused for the same reason, they are one entry, with the question's start alone.
    const entries = await recordOf(id);
    expect(entries).toHaveLength(4);
    expect(entries.find(({ times }) => times === 3)).toMatchObject({ state: "refused" });
    expect(entries.every(({ question }) => question.length <= 200)).toBe(true);
    expect(limitsTold).toEqual([]);
  });

  it("is refused in a test instance, before its length is looked at", async () => {
    const id = await aTool("allowed");
    const { app: testInstance } = await start(true);
    try {
      const source = { toolId: id, version: 1, openedBy: ANN, causes: [] };
      const asked = testInstance.get(ToolQuestions).ask(source, { ...ASKED, question: "" });
      expect(await codeOf(asked)).toBe("test-instance");
    } finally {
      await testInstance.close();
    }
  });

  it("stops at the limit an hour, those asked first included and those refused not", async () => {
    const id = await aTool("asked");
    await codeOf(ask(id, { question: "" }));
    for (let asked = 0; asked < QUESTIONS_AN_HOUR - 1; asked += 1) await ask(id);
    const lastTwo = await Promise.all([codeOf(ask(id)), codeOf(ask(id))]);
    expect(lastTwo).toEqual(expect.arrayContaining([undefined, "limit"]));

    await schedule.advanceBy(HOUR_MS);
    expect(await codeOf(ask(id))).toBeUndefined();
    expect(limitsTold).toEqual([]);
  });

  it("is refused once the day's tokens are used, told once a day, until the limit is raised", async () => {
    const id = await aTool("allowed");
    const { id: questionId } = await ask(id);
    await use(id, questionId, 9_999);
    expect(limitsTold).toEqual([]);
    recordsChanged.length = 0;
    await use(id, questionId, 12_000);
    // Its page shows the limit reached though the turn goes on.
    expect(recordsChanged).toContain(id);
    expect(limitsTold).toMatchObject([{ toolId: id, name: "Morning report", tokenLimit: 10_000 }]);

    await expect(ask(id)).rejects.toThrow(
      "This tool used its 10,000 tokens for today. It asks nothing more until 00:00, when the day turns.",
    );
    await tools.setTokenLimit(id, 12_001);
    expect(await codeOf(ask(id))).toBeUndefined();
    await tools.setTokenLimit(id, 10_000);
    expect(await codeOf(ask(id))).toBe("limit");
    expect(limitsTold).toHaveLength(1);
    expect(limitsRaised).toEqual([id]);

    await schedule.advanceBy(DAY_MS / 2);
    expect(await codeOf(ask(id))).toBeUndefined();
    const { used, usedBy } = await app.get(ToolTokens).tokensToday(id);
    expect({ used, usedBy }).toEqual({ used: 0, usedBy: [] });
  });

  it("isn't in the record as put when its Thread couldn't be opened", async () => {
    const id = await aTool("allowed");
    people.failure = new Error("The database is down.");

    await expect(ask(id)).rejects.toThrow("The database is down.");

    expect(await recordOf(id)).toMatchObject([{ state: "refused", threadId: null }]);
    expect(told).toEqual([]);
  });

  it("goes after 90 days, but not while it is answered", async () => {
    const id = await aTool("allowed");
    const { id: ended } = await ask(id);
    await questions.ended(ended, { outcome: "stopped" }, NOON);
    const { id: answering } = await ask(id);
    await schedule.advanceBy(91 * DAY_MS);
    await schedule.runDaily(OLD_QUESTIONS_SWEEP);

    expect(await recordOf(id)).toMatchObject([{ id: answering }]);
  });
});

describe("a question asked first", { timeout: 60_000 }, () => {
  it("waits for the user, and is put once, on their word", async () => {
    const id = await aTool("asked");
    const asked = await ask(id);
    expect(asked).toMatchObject({
      content: { person: { name: "Andy" }, question: ASKED.question, material: ASKED.material },
    });
    expect(people.asked).toEqual([]);
    expect(await questions.waitingRequests(id)).toEqual([]);

    expect(await questions.answer(id, asked.id, true, BEN)).toEqual({ id: asked.id });
    expect(await codeOf(questions.answer(id, asked.id, true, BEN))).toBe("asked-and-declined");
    expect(people.asked).toMatchObject([{ question: { material: ASKED.material } }]);
    expect(await recordOf(id)).toMatchObject([{ state: "answering", allowed: { by: BEN } }]);
  });

  it("ends as declined when they say no: a page by its call, the background by the event", async () => {
    const id = await aTool("asked");
    const byPage = await askedFirst(id);
    expect(await codeOf(questions.answer(id, byPage, false, ANN))).toBe("asked-and-declined");
    expect(told).toEqual([]);

    const inBackground = await askedFirst(id, null);
    expect(await questions.waitingRequests()).toMatchObject([
      { toolId: id, id: inBackground, toolName: "Morning report", askedAt: NOON },
    ]);
    const none = { waitingRequests: () => Promise.resolve([]) };
    const requests = new ToolRequests(
      none as unknown as ToolCreates,
      questions,
      none as unknown as ToolWorkChanges,
    );
    expect(await requests.waitingRequests()).toMatchObject([
      { id: inBackground, content: { record: "question", person: { roleKey: "cto" } } },
    ]);
    await codeOf(questions.answer(id, inBackground, false, ANN));
    expect(told).toMatchObject([
      { questionId: inBackground, byPage: false, ending: { outcome: "declined" } },
    ]);
    expect(await questions.waitingRequests()).toEqual([]);
    const states = (await recordOf(id)).map(({ state }) => state);
    expect(states).toEqual(["declined", "declined"]);
  });

  it("waits a day for a page and 7 days for the background, while the tool may ask", async () => {
    const id = await aTool("asked");
    const byPage = await askedFirst(id);
    const [first, second] = [await askedFirst(id, null), await askedFirst(id, null)];
    await tools.takeBackAccess(id, "ask-people");
    expect(await questions.waitingRequests(id)).toEqual([]);
    await tools.giveAccess(id, 1, "ask-people", "asked", A_USER);
    await tools.setPeople(id, "ask-people", ["cto"], A_USER);

    await schedule.advanceBy(DAY_MS);
    expect(await codeOf(questions.answer(id, byPage, true, ANN))).toBe("asked-and-declined");
    expect(await codeOf(questions.answer(id, first, true, ANN))).toBeUndefined();
    await schedule.advanceBy(6 * DAY_MS);
    expect(await questions.waitingRequests(id)).toEqual([]);
    expect(await codeOf(questions.answer(id, second, true, ANN))).toBe("asked-and-declined");
  });

  it("is checked again on Yes, and the background is told it failed", async () => {
    const id = await aTool("asked");
    const [person, sounded, used] = [
      await askedFirst(id, null),
      await askedFirst(id, null),
      await askedFirst(id, null),
    ];
    await tools.setPeople(id, "ask-people", ["developer"], A_USER);
    expect(await codeOf(questions.answer(id, person, true, ANN))).toBe("not-available");
    expect(told).toMatchObject([{ questionId: person, ending: { outcome: "failed" } }]);

    await tools.setPeople(id, "ask-people", ["cto"], A_USER);
    alarm.on = true;
    expect(await codeOf(questions.answer(id, sounded, true, ANN))).toBe("alarm");
    expect(told).toHaveLength(1);
    alarm.on = false;
    await questions.tellEnded();
    expect(told).toHaveLength(2);

    await tools.giveAccess(id, 1, "ask-people", "allowed", A_USER);
    const { id: put } = await ask(id);
    await use(id, put, 10_000);
    expect(await codeOf(questions.answer(id, used, true, ANN))).toBe("limit");
    expect(people.asked).toHaveLength(1);
    const refused = (await recordOf(id)).filter(({ state }) => state === "refused");
    expect(refused).toHaveLength(3);
    expect(refused.every(({ allowed }) => allowed !== null)).toBe(true);
  });
});

describe("how a question ended", { timeout: 60_000 }, () => {
  it("is told once, after the all clear, when the alarm was on as it ended", async () => {
    const { id: questionId } = await ask(await aTool("allowed"));
    alarm.on = true;
    await questions.ended(questionId, { outcome: "stopped" }, NOON);
    await questions.tellEnded();
    expect(told).toEqual([]);

    alarm.on = false;
    await Promise.all([questions.tellEnded(), questions.tellEnded()]);
    expect(told).toMatchObject([{ questionId, ending: { outcome: "stopped" }, occurredAt: NOON }]);
  });

  it("is settled at the next start when The Office stopped before it was told", async () => {
    const id = await aTool("allowed");
    const put = [await ask(id), await ask(id), await ask(id)].map((question) => question.id);
    const [answered, gone, going] = people.asked.map(({ threadId }) => threadId);
    people.endings.set(answered!, { outcome: "answered", answer: "Fine." });
    people.endings.delete(gone!);
    expect(people.endings.get(going!)).toBe("answering");

    await questions.settle();
    await questions.settle();

    const ends = told.filter(({ toolId }) => toolId === id);
    expect(ends.map(({ questionId, ending }) => [questionId, ending])).toEqual([
      [put[0], { outcome: "answered", answer: "Fine." }],
      [put[1], { outcome: "failed" }],
    ]);
    const states = new Map((await recordOf(id)).map((entry) => [entry.id, entry]));
    expect(put.map((each) => states.get(each)?.state)).toEqual(["answered", "failed", "answering"]);
    expect(states.get(put[1]!)?.threadId).toBeNull();
  });

  it("is failed when its Thread is deleted before its person answered", async () => {
    const id = await aTool("allowed");
    const { id: questionId } = await ask(id);
    await questions.threadDeleted(questionId);
    expect(told).toMatchObject([{ questionId, ending: { outcome: "failed" } }]);
    expect(await recordOf(id)).toMatchObject([{ state: "failed", threadId: null }]);
  });
});
