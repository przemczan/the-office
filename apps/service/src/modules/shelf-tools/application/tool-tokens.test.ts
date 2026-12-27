import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { freshTestDatabase, type FreshTestDatabase } from "../../../../test/test-database.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import { runWithToolBehind, type ToolBehind } from "../../../platform/events/tool-behind.js";
import type { ManualSchedule } from "../../../platform/schedule/schedule.fixtures.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { ScheduleModule } from "../../../platform/schedule/schedule.module.js";
import { TokensCounted, TurnEnded } from "../../conversations/index.js";
import { ToolQuestionEvents, sourceOf } from "../adapters/conversations/tool-question-events.js";
import { PostgresShelfToolRepository } from "../adapters/postgres/postgres-shelf-tool-repository.js";
import type { ShelfTool } from "../domain/shelf-tool.js";
import { ShelfToolTokenLimitRaised } from "../domain/shelf-tool-events.js";
import { OfficeAlarm } from "../ports/office-alarm.js";
import { ShelfToolRepository } from "../ports/shelf-tool-repository.js";
import {
  officeRecordStandIns,
  RECORDS,
  RecordedPeople,
  RecordedQueue,
  SwitchedAlarm,
  TOOL_QUESTIONS_PROVIDERS,
} from "../shelf-tools.fixtures.js";
import { ToolQuestions } from "./tool-questions.js";
import { ToolTokens, OLD_TOKENS_SWEEP } from "./tool-tokens.js";

type Thread = TurnEnded["thread"];

const NOON = new Date(2026, 11, 26, 12);
const HOUR_MS = 60 * 60 * 1000;
const MIDNIGHT = new Date(2026, 11, 27);
const AFTER_MIDNIGHT = new Date(2026, 11, 27, 1);
const NONE = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 };
const TASK: string = RECORDS.shownTask;

const people = new RecordedPeople();
const queue = new RecordedQueue();
let app: INestApplication;
let database: FreshTestDatabase;
let schedule: ManualSchedule;
let tokens: ToolTokens;
let bus: EventBus;

beforeAll(async () => {
  database = await freshTestDatabase();
  ({ app } = await startTestApplication({
    database: { url: database.url },
    imports: [EventsModule, ScheduleModule],
    providers: [
      { provide: ShelfToolRepository, useClass: PostgresShelfToolRepository },
      { provide: OfficeAlarm, useValue: new SwitchedAlarm() },
      ...TOOL_QUESTIONS_PROVIDERS,
      ...officeRecordStandIns(undefined, undefined, undefined, undefined, people, queue),
      ToolQuestionEvents,
    ],
  }));
  schedule = app.get(Schedule);
  tokens = app.get(ToolTokens);
  bus = app.get(EventBus);
});

beforeEach(() => {
  schedule.setTime(NOON);
});

afterAll(async () => {
  await app.close();
  await database.drop();
});

/** A tool that put one question, with the Thread the question opened. */
async function asked(): Promise<ToolBehind & { readonly thread: Thread }> {
  const toolId = randomUUID();
  const tool: ShelfTool = {
    id: toolId,
    name: "Morning report",
    whatItDoes: "Sums up.",
    icon: "zap",
    colour: "green",
    example: null,
    versionInUse: 1,
    waitingVersion: null,
    lastVersion: 1,
    access: { "ask-people": "allowed" },
    projects: {},
    installedApps: {},
    people: { "ask-people": ["cto"] },
    accessGivers: {},
    siteGivers: {},
    tokenLimit: 1_000_000,
    sites: [],
    switchedOff: null,
    removed: null,
    backgroundStopped: null,
    backgroundResumedAt: null,
    schedule: null,
    scheduleNextDueAt: null,
  };
  await app.get(ShelfToolRepository).add({
    tool,
    files: [{ path: "index.html", content: Buffer.from("Hi"), fetchedFrom: null }],
    version: {
      number: 1,
      changed: "Made it.",
      filesChanged: 0,
      author: { kind: "person", roleKey: "cto" },
      threadId: null,
      madeAt: NOON,
      madeFrom: null,
      declaration: {
        format: 1,
        page: "index.html",
        dataFormat: 1,
        access: {},
        background: null,
        sites: null,
        secrets: {},
      },
      waitsFor: [],
    },
  });
  const { id: questionId } = await app
    .get(ToolQuestions)
    .ask(
      { toolId, version: 1, openedBy: null, causes: [] },
      { person: "cto", question: "How are things?", material: "" },
    );
  const { threadId } = people.asked.at(-1)!;
  const thread = aThread(threadId, {
    home: { kind: "chat", roleKey: "cto" },
    startedByTool: { toolId, questionId, name: "Morning report", version: 1 },
  });
  return { toolId, questionId, name: "Morning report", version: 1, thread };
}

function aThread(id: string, given: Partial<Thread>): Thread {
  return {
    id,
    startedAt: NOON,
    stageThread: false,
    tokens: NONE,
    runningTurnTokens: NONE,
    ...given,
  } as Thread;
}

function stageThread(taskId = TASK, given: Partial<Thread> = {}): Thread {
  return aThread(randomUUID(), { home: { kind: "task", taskId }, stageThread: true, ...given });
}

const running = (thread: Thread, output: number, at = NOON) =>
  bus.publish(
    new TokensCounted(
      { ...thread, runningTurnTokens: { input: 1, output, cacheRead: 9_000, cacheCreation: 2 } },
      at,
    ),
  );
const ended = (thread: Thread, output: number, at = NOON) =>
  bus.publish(
    new TurnEnded(
      { ...thread, tokens: { input: 1, output, cacheRead: 9_000, cacheCreation: 2 } },
      at,
    ),
  );
const refusal = (toolId: string) => people.refusalOfStart!(toolId);
const usedToday = async (toolId: string) => (await tokens.tokensToday(toolId)).used;

/** Runs the start of a Task as a call of a person in the question's Thread. */
const startedThere = ({ toolId, questionId, name, version }: ToolBehind, taskId = TASK) =>
  runWithToolBehind({ toolId, questionId, name, version }, () => tokens.taskStarted(taskId, NOON));

describe("the tokens of a tool's day", { timeout: 60_000 }, () => {
  it("hold the Tasks the tool queued itself once they are used up, until the day turns", async () => {
    const { thread: _thread, ...tool } = await asked();
    const { toolId } = tool;
    await runWithToolBehind({ ...tool, questionId: null }, () => tokens.taskQueued(TASK, NOON));
    await tokens.taskLeftQueue(TASK, true);
    await tokens.taskStarted(TASK, NOON);
    expect(await queue.holdOf!(toolId)).toBeUndefined();

    await ended(stageThread(), 1_000_000);
    expect((await tokens.tokensToday(toolId)).usedBy).toMatchObject([
      { kind: "task", taskId: TASK, tokens: 1_000_003 },
    ]);
    expect(await queue.holdOf!(toolId)).toEqual({
      reason: "The tool Morning report has used its tokens for today · resets 00:00",
      short: "Tool's tokens used",
      until: MIDNIGHT,
    });
    schedule.setTime(AFTER_MIDNIGHT);
    expect(await queue.holdOf!(toolId)).toBeUndefined();
    await tokens.taskEnded(TASK, NOON);
  });

  it("have the queue go on once the limit is raised", async () => {
    const before = queue.releases;
    await bus.publish(new ShelfToolTokenLimitRaised(randomUUID()));
    expect(queue.releases).toBe(before + 1);
  });

  it("are a question's input, output and cache writes, however often they are counted", async () => {
    const { toolId, questionId, thread } = await asked();
    await Promise.all([running(thread, 100), running(thread, 100), running(thread, 100)]);
    expect(await usedToday(toolId)).toBe(103);
    await ended(thread, 97);
    // A count of the turn that comes after its end.
    await running(thread, 80);

    const today = await tokens.tokensToday(toolId);
    expect(today).toMatchObject({ used: 100, resetsAt: MIDNIGHT });
    expect(today.usedBy).toMatchObject([
      { kind: "question", questionId, roleKey: "cto", tokens: 100, startedEarlier: false },
    ]);
  });

  it("go to the day they are used, whichever day the question began", async () => {
    const { toolId, thread } = await asked();
    await running(thread, 97);
    schedule.setTime(AFTER_MIDNIGHT);
    expect(await usedToday(toolId)).toBe(0);
    await ended(thread, 147, AFTER_MIDNIGHT);

    expect(await tokens.tokensToday(toolId)).toMatchObject({
      used: 50,
      usedBy: [{ tokens: 50, startedEarlier: true }],
    });
    await schedule.advanceBy(100 * 24 * HOUR_MS);
    await schedule.runDaily(OLD_TOKENS_SWEEP);
    schedule.setTime(NOON);
    expect(await usedToday(toolId)).toBe(0);
  });

  it("leave out what a user's own messages use, and the Consultations called after them", () => {
    const startedByTool = { toolId: "t", questionId: "q", name: "Report", version: 1 };
    const home = { kind: "chat", roleKey: "cto" } as const;
    const consultation = { decisionId: "d", askerThreadId: "a", askerRoleKey: "cto" };
    const question = { kind: "question", toolId: "t", id: "q" };
    const of = (given: Partial<Thread>) => sourceOf(aThread("thread", { home, ...given }));
    const wrote = { ...startedByTool, userWrote: true } as const;
    const answered = { ...startedByTool, ended: "answered" } as const;

    expect(of({ startedByTool })).toEqual(question);
    expect(of({ startedByTool: wrote })).toEqual(question);
    expect(of({ startedByTool: answered })).toEqual(question);
    expect(of({ startedByTool: { ...answered, userWrote: true } })).toBeUndefined();
    expect(of({ startedByTool, consultation })).toEqual(question);
    expect(of({ startedByTool: wrote, consultation })).toBeUndefined();
    expect(of({})).toBeUndefined();
    expect(of({ home: { kind: "task", taskId: TASK } })).toBeUndefined();
  });

  it("take in a Task started in the question's Thread, every Stage with its Consultations", async () => {
    const question = await asked();
    const [stage, usersOwn] = [stageThread(), stageThread(TASK, { stageThread: false })];
    const calledBy = (asker: Thread) =>
      stageThread(TASK, {
        stageThread: false,
        consultation: { decisionId: "d", askerThreadId: asker.id, askerRoleKey: "developer" },
      });
    await ended(stage, 97);
    expect(await usedToday(question.toolId)).toBe(0);

    await startedThere(question);
    await ended({ ...stage, startedAt: new Date(NOON.getTime() + 1) }, 97);
    await ended(calledBy(stage), 47);
    await ended(usersOwn, 1_000);
    await ended(calledBy(usersOwn), 1_000);
    expect(await tokens.tokensToday(question.toolId)).toMatchObject({
      used: 150,
      usedBy: [{ kind: "task", taskId: TASK, title: "Task in shown", tokens: 150 }],
    });

    await tokens.taskEnded(TASK, NOON);
    await ended(stage, 5_000);
    expect(await usedToday(question.toolId)).toBe(150);

    // Started over by a user it counted no more; started there again, it counts from then.
    await startedThere(question);
    const goingOn = { ...stage, startedAt: new Date(NOON.getTime() - 1) };
    await running({ ...goingOn, tokens: { ...NONE, output: 5_003 } }, 17);
    expect(await usedToday(question.toolId)).toBe(170);
    await tokens.taskEnded(TASK, NOON);
  });

  it("take in a Task queued there from its start, unless it leaves the queue without one", async () => {
    const question = await asked();
    const [first, second] = [randomUUID(), randomUUID()];
    for (const taskId of [first, second]) {
      await runWithToolBehind(question, () => tokens.taskQueued(taskId, NOON));
    }
    await tokens.taskLeftQueue(first, true);
    await tokens.taskStarted(first, NOON);
    await tokens.taskLeftQueue(second, false);
    await tokens.taskStarted(second, NOON);

    // Parked and queued again by a user, who takes it out.
    await tokens.taskLeftQueue(first, false);
    await ended(stageThread(first), 7);
    await ended(stageThread(second), 1_000);
    expect(await usedToday(question.toolId)).toBe(10);
  });

  it("hold back a Start in the tool's Threads once they are used, until the limit is raised", async () => {
    const { toolId, thread } = await asked();
    const { tokenLimit } = (await app.get(ShelfToolRepository).find(toolId))!;
    expect(await refusal(toolId)).toBeUndefined();

    await ended(thread, tokenLimit!);
    expect(await refusal(toolId)).toMatch(
      /^The tool .+ used its [\d,]+ tokens for today, so nothing new starts/,
    );

    await app
      .get(ShelfToolRepository)
      .update(toolId, ({ tool }) => ({ tool: { ...tool, tokenLimit: tokenLimit! * 2 } }));
    expect(await refusal(toolId)).toBeUndefined();
    expect(await refusal(randomUUID())).toBeUndefined();
  });

  it("take in a Task started there again, though a Parked one resumed through the queue before", async () => {
    const question = await asked();
    const taskId = randomUUID();
    await tokens.taskLeftQueue(taskId, true);
    await tokens.taskEnded(taskId, NOON);
    await startedThere(question, taskId);
    await ended(stageThread(taskId), 7);
    expect(await usedToday(question.toolId)).toBe(10);
  });

  it("leave out a Task a user started, and one the queue started as the person's call let it", async () => {
    const question = await asked();
    const [users, fromQueue] = [randomUUID(), randomUUID()];
    await tokens.taskStarted(users, NOON);
    await runWithToolBehind(question, async () => {
      await tokens.taskLeftQueue(fromQueue, true);
      await tokens.taskStarted(fromQueue, NOON);
    });
    await ended(stageThread(users), 1_000);
    await ended(stageThread(fromQueue), 1_000);
    expect(await usedToday(question.toolId)).toBe(0);
  });
});
