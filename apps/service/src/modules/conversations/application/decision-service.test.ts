import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../test/test-application.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { EventsModule } from "../../../platform/events/events.module.js";
import { DUTIES, PASSED_OVER_AS_ASKER, RoleCards } from "../../people/index.js";
import { PostgresThreadRepository } from "../adapters/postgres/postgres-thread-repository.js";
import { DecisionAnswered, DecisionClosed } from "../domain/conversation-events.js";
import { oneOptionAnswer } from "../domain/decision.js";
import { DRAFT, SESSION } from "../domain/decision.fixtures.js";
import type { Thread } from "../domain/thread.js";
import { openDecision, passDecisionOn } from "../domain/thread-changes.js";
import { aThread } from "../domain/thread.fixtures.js";
import { ThreadRepository } from "../ports/thread-repository.js";
import { DecisionService } from "./decision-service.js";
import { ThreadRunner } from "./thread-runner.js";
import { DutiesStandIn, dutiesProvider } from "./duties.fixtures.js";
import { NO_WORK_RECORDS } from "./work-records.fixtures.js";
import { WorkRecords, type WorkRecordSource } from "./work-records.js";

let app: INestApplication;
let repository: PostgresThreadRepository;
let decisions: DecisionService;
const closed: DecisionClosed[] = [];
const answered: DecisionAnswered[] = [];
/** The Initiatives' planning Threads, by their ids; every other Thread on one is a shaping Thread. */
const planningThreads = new Set<string>();
/** Each Initiative's own Attachments, by its id. */
const initiativeAttachments = new Map<string, readonly string[]>();
/** The Tasks in Auto mode. */
const autoModeTasks = new Set<string>();
/** The Initiatives in Auto mode by their own switch. */
const autoModeInitiatives = new Set<string>();
/** The Role planning each Task, by its id. */
const plannedBy = new Map<string, string>();
const duties = new DutiesStandIn();
const work: WorkRecordSource = {
  ...NO_WORK_RECORDS,
  taskAutoMode: (taskId) => Promise.resolve(autoModeTasks.has(taskId)),
  initiativeAutoMode: (initiativeId) => Promise.resolve(autoModeInitiatives.has(initiativeId)),
  plansTask: (taskId, roleKey) => Promise.resolve(plannedBy.get(taskId) === roleKey),
  isInitiativePlanningThread: (_initiativeId, threadId) =>
    Promise.resolve(planningThreads.has(threadId)),
  initiativeAttachmentIds: (initiativeId) =>
    Promise.resolve(initiativeAttachments.get(initiativeId) ?? []),
  initiativeTaskAttachmentIds: () => Promise.resolve([]),
};

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    imports: [EventsModule],
    providers: [
      DecisionService,
      PostgresThreadRepository,
      { provide: ThreadRepository, useExisting: PostgresThreadRepository },
      // Opening and closing a Decision needs none of these: it never reaches a session.
      { provide: ThreadRunner, useValue: {} },
      {
        provide: RoleCards,
        useValue: { find: (key: string) => Promise.resolve({ card: { name: `Name of ${key}` } }) },
      },
      dutiesProvider(duties),
      WorkRecords,
    ],
  }));
  app.get(WorkRecords).provide(work);
  repository = app.get(PostgresThreadRepository);
  decisions = app.get(DecisionService);
  app.get(EventBus).subscribe(DecisionClosed, (event) => {
    closed.push(event);
  });
  app.get(EventBus).subscribe(DecisionAnswered, (event) => {
    answered.push(event);
  });
});

afterAll(async () => {
  await app.close();
});

/**
 * A Stage Thread on the Task waiting on a Decision, on the user or put to `putTo`: its answer goes
 * to the Pipeline, not into a session, so no ThreadRunner is needed to answer it.
 */
async function waitingOn(
  taskId: string,
  putTo?: string,
  { stageThread = true, state = "waiting" }: Partial<Pick<Thread, "stageThread" | "state">> = {},
): Promise<Thread> {
  const thread = aThread({
    id: randomUUID(),
    home: { kind: "task", taskId },
    roleKey: "developer",
    stageThread,
    state,
  });
  await repository.add(thread);
  const { thread: waiting } = await repository.update(thread.id, (latest) =>
    openDecision(latest, { ...DRAFT, id: randomUUID(), askedAt: new Date(), putTo }),
  );
  return waiting;
}

function decisionOf(thread: Thread): string {
  const [decision] = thread.openDecisions;
  if (!decision) throw new Error(`Thread ${thread.id} waits on no Decision.`);
  return decision.id;
}

describe("closing the Decisions of a dropped Task", () => {
  it("closes those waiting on the user and on a Consultant, and only on that Task", async () => {
    const dropped = randomUUID();
    const other = randomUUID();
    const onTheUser = await waitingOn(dropped);
    const onTheCto = await waitingOn(dropped, "cto");
    const onAnotherTask = await waitingOn(other);

    await decisions.closeOnDroppedTask(dropped);

    for (const thread of [onTheUser, onTheCto]) {
      expect(await repository.decision(decisionOf(thread))).toMatchObject({
        answer: undefined,
        closedAt: expect.any(Date),
      });
      expect((await repository.find(thread.id))?.openDecisions).toEqual([]);
    }
    expect(closed.map(({ decision }) => decision.id)).toEqual(
      expect.arrayContaining([decisionOf(onTheUser), decisionOf(onTheCto)]),
    );
    expect(await decisions.listUnansweredOn(dropped)).toEqual([]);
    expect(await decisions.openOn(dropped)).toBe(0);
    expect(await decisions.waitingOnTheUserOn(dropped)).toEqual([]);
    expect((await decisions.listOpen()).map(({ taskId }) => taskId)).not.toContain(dropped);
    expect((await decisions.listUnansweredOn(other)).map(({ id }) => id)).toEqual([
      decisionOf(onAnotherTask),
    ]);
  });

  it("refuses an answer to a closed Decision, in words saying its Task was dropped", async () => {
    const taskId = randomUUID();
    const waiting = await waitingOn(taskId);
    await decisions.closeOnDroppedTask(taskId);

    await expect(
      decisions.answer(decisionOf(waiting), oneOptionAnswer(0), { kind: "user", user: null }),
    ).rejects.toMatchObject({ reasons: ["This Decision was closed: its Task was dropped."] });
  });

  it("leaves the Thread free for a new Decision on the same Task", async () => {
    const taskId = randomUUID();
    const waiting = await waitingOn(taskId);
    await decisions.closeOnDroppedTask(taskId);

    const { thread: again } = await repository.update(waiting.id, (latest) =>
      openDecision(latest, { ...DRAFT, id: randomUUID(), askedAt: new Date() }),
    );

    expect(again.openDecisions).toHaveLength(1);
  });

  it("leaves an answered Decision as it was", async () => {
    const taskId = randomUUID();
    const waiting = await waitingOn(taskId);
    const id = decisionOf(waiting);
    await decisions.answer(id, oneOptionAnswer(1), { kind: "user", user: null });
    const answeredDecision = await repository.decision(id);

    await decisions.closeOnDroppedTask(taskId);

    expect(await repository.decision(id)).toEqual(answeredDecision);
    expect(answeredDecision?.closedAt).toBeUndefined();
  });
});

/** A Thread on the Initiative with a session of its own, its planning Thread or else its shaping Thread. */
async function onInitiative(
  initiativeId: string,
  kind: "shaping" | "planning",
): Promise<{ readonly thread: Thread; readonly sessionId: string }> {
  const sessionId = randomUUID();
  const thread = aThread({
    id: randomUUID(),
    home: { kind: "initiative", initiativeId },
    roleKey: "planner",
    session: { ...SESSION, id: sessionId },
  });
  await repository.add(thread);
  if (kind === "planning") planningThreads.add(thread.id);
  return { thread, sessionId };
}

describe("Decisions on an Initiative as a whole", () => {
  it("are refused a Task in the shaping Thread", async () => {
    const { sessionId } = await onInitiative(randomUUID(), "shaping");

    await expect(decisions.open(sessionId, DRAFT, { taskId: randomUUID() })).rejects.toMatchObject({
      reasons: ["In the shaping Thread a Decision is on no Task: leave taskId out."],
    });
  });

  it("name only the Initiative's own Attachments", async () => {
    const initiativeId = randomUUID();
    initiativeAttachments.set(initiativeId, ["of-the-initiative"]);
    const { sessionId } = await onInitiative(initiativeId, "shaping");

    await expect(
      decisions.open(sessionId, { ...DRAFT, attachmentIds: ["of-another-record"] }),
    ).rejects.toMatchObject({ reasons: [expect.stringContaining("of-another-record")] });
    const { decision } = await decisions.open(sessionId, {
      ...DRAFT,
      attachmentIds: ["of-the-initiative"],
    });
    expect(decision).toMatchObject({ taskId: undefined, attachmentIds: ["of-the-initiative"] });
  });

  it("wait on the user beside those on Tasks, never a chat's call or a Consultant's", async () => {
    const initiativeId = randomUUID();
    const shaping = await onInitiative(initiativeId, "shaping");
    const planning = await onInitiative(initiativeId, "planning");
    const calling = await onInitiative(randomUUID(), "shaping");
    const taskId = randomUUID();
    const onShaping = await decisions.open(shaping.sessionId, DRAFT);
    const onPlanning = await decisions.open(planning.sessionId, DRAFT);
    const onTask = await decisions.open(planning.sessionId, DRAFT, { taskId });
    const call = await decisions.open(calling.sessionId, DRAFT, { putTo: "devops" });
    const chat = aThread({ id: randomUUID(), roleKey: "planner" });
    await repository.add(chat);
    const { thread: chatCalling } = await repository.update(chat.id, (latest) =>
      openDecision(latest, { ...DRAFT, id: randomUUID(), askedAt: new Date(), putTo: "devops" }),
    );

    const open = await decisions.listOpen();

    const ids = open.map(({ id }) => id);
    expect(open).toContainEqual(
      expect.objectContaining({ id: onShaping.decision.id, taskId: undefined, initiativeId }),
    );
    expect(open).toContainEqual(
      expect.objectContaining({ id: onPlanning.decision.id, initiativeId }),
    );
    expect(open.filter(({ id }) => id === onTask.decision.id)).toEqual([
      expect.objectContaining({ taskId }),
    ]);
    expect(open.find(({ id }) => id === onTask.decision.id)?.initiativeId).toBeUndefined();
    expect(ids).not.toContain(call.decision.id);
    expect(ids).not.toContain(decisionOf(chatCalling));
    await expect(decisions.openInThread(planning.thread.id)).resolves.toEqual([
      { taskId: undefined, question: expect.any(String) },
      { taskId, question: expect.any(String) },
    ]);
  });

  it("close as the Initiative ends, in its every Thread, leaving those on its Tasks and other Initiatives'", async () => {
    const initiativeId = randomUUID();
    const shaping = await onInitiative(initiativeId, "shaping");
    const planning = await onInitiative(initiativeId, "planning");
    const elsewhere = await onInitiative(randomUUID(), "shaping");
    const taskId = randomUUID();
    const onShaping = await decisions.open(shaping.sessionId, DRAFT);
    const call = await decisions.open(planning.sessionId, DRAFT, { putTo: "devops" });
    const onTask = await decisions.open(planning.sessionId, DRAFT, { taskId });
    const onOther = await decisions.open(elsewhere.sessionId, DRAFT);

    await decisions.closeOnInitiative(initiativeId);

    for (const { decision } of [onShaping, call]) {
      expect(await repository.decision(decision.id)).toMatchObject({
        answer: undefined,
        closedAt: expect.any(Date),
      });
    }
    expect(closed.map(({ decision }) => decision.id)).toEqual(
      expect.arrayContaining([onShaping.decision.id, call.decision.id]),
    );
    expect((await repository.find(planning.thread.id))?.openDecisions.map(({ id }) => id)).toEqual([
      onTask.decision.id,
    ]);
    const open = (await decisions.listOpen()).map(({ id }) => id);
    expect(open).not.toContain(onShaping.decision.id);
    expect(open).toContain(onOther.decision.id);
    await expect(
      decisions.answer(onShaping.decision.id, oneOptionAnswer(0), { kind: "user", user: null }),
    ).rejects.toMatchObject({ reasons: ["This Decision was closed: its Initiative ended."] });
  });
});

/** A person's Thread on a Task waiting on a Decision, its person still answering. */
const inPersonsThread = (taskId: string, putTo?: string) =>
  waitingOn(taskId, putTo, { stageThread: false, state: "answering" });

describe("dismissing a Decision", () => {
  it("closes it as the user's answer, raising DecisionAnswered, and starts no turn", async () => {
    // No ThreadRunner is there: a dismissal never reaches a session.
    const taskId = randomUUID();
    const waiting = await inPersonsThread(taskId);
    const id = decisionOf(waiting);

    const thread = await decisions.answer(
      id,
      { kind: "dismissed", generalComment: "Not needed now." },
      { kind: "user", user: null },
    );

    expect(thread).toMatchObject({ state: "answering", openDecisions: [] });
    expect(await repository.decision(id)).toMatchObject({
      inStageThread: false,
      answer: { kind: "dismissed", generalComment: "Not needed now.", user: null },
    });
    expect(answered.map(({ decision }) => decision.id)).toContain(id);
    expect(await decisions.openOn(taskId)).toBe(0);
    const [line] = (await repository.messages(waiting.id)).filter(
      (message) => message.kind === "decision-answer",
    );
    expect(line).toMatchObject({
      decisionId: id,
      answer: { kind: "dismissed", generalComment: "Not needed now." },
      delivery: "waiting",
    });
  });

  it("is refused in a Stage Thread, put to a Consultant, by anyone but the user, and once answered", async () => {
    const dismissal = { kind: "dismissed" } as const;
    const user = { kind: "user", user: null } as const;
    const inStage = decisionOf(await waitingOn(randomUUID()));
    await expect(decisions.answer(inStage, dismissal, user)).rejects.toMatchObject({
      reasons: ["A Decision in a Stage Thread can't be dismissed: its Stage waits on the answer."],
    });
    const consulted = decisionOf(await inPersonsThread(randomUUID(), "cto"));
    await expect(decisions.answer(consulted, dismissal, user)).rejects.toMatchObject({
      reasons: [
        "This Decision is put to the person in the Role cto, who answers it in a Consultation: it can't be dismissed.",
      ],
    });
    const open = decisionOf(await inPersonsThread(randomUUID()));
    await expect(decisions.answer(open, dismissal, { kind: "the-office" })).rejects.toMatchObject({
      reasons: ["Only the user dismisses a Decision, on its card."],
    });
    await decisions.answer(open, dismissal, user);
    await expect(decisions.answer(open, dismissal, user)).rejects.toMatchObject({
      reasons: ["This Decision is answered already."],
    });
  });
});

/** A Stage Thread of a Developer on the Task, or another kind of Thread. */
async function stageThreadOn(
  taskId: string,
  { stageThread = true }: { stageThread?: boolean } = {},
): Promise<string> {
  const sessionId = randomUUID();
  await repository.add(
    aThread({
      id: randomUUID(),
      home: { kind: "task", taskId },
      roleKey: "developer",
      stageThread,
      session: { ...SESSION, id: sessionId, roleKey: "developer" },
    }),
  );
  return sessionId;
}

function inAutoMode(): string {
  const taskId = randomUUID();
  autoModeTasks.add(taskId);
  return taskId;
}

describe("a Decision in a Stage in Auto mode", () => {
  beforeEach(() => {
    for (const duty of DUTIES) duties.set(duty.key, duty.defaultRoleKey ?? undefined);
    duties.notConsultants.clear();
  });

  it("goes to the holder of its topic's duty, recording the routing", async () => {
    const taskId = inAutoMode();
    const sessionId = await stageThreadOn(taskId);

    const { decision } = await decisions.open(sessionId, DRAFT, { topic: "review-and-quality" });

    expect(decision).toMatchObject({
      putTo: "reviewer",
      autoMode: {
        topic: "review-and-quality",
        duty: "reviews",
        fellBack: false,
        passedOver: [],
      },
    });
  });

  it("goes to the CTO with no topic, and to the CTO when the topic's holder can't be consulted", async () => {
    const withNoTopic = await decisions.open(await stageThreadOn(inAutoMode()), DRAFT);
    duties.notConsultants.add("reviewer");
    const passedOver = await decisions.open(await stageThreadOn(inAutoMode()), DRAFT, {
      topic: "review-and-quality",
    });

    expect(withNoTopic.decision).toMatchObject({ putTo: "cto", autoMode: { topic: "other" } });
    expect(passedOver.decision).toMatchObject({
      putTo: "cto",
      autoMode: {
        duty: "answers-in-auto-mode",
        fellBack: true,
        passedOver: [{ roleKey: "reviewer", why: "can't be consulted" }],
      },
    });
  });

  it("waits on the user, with the record of why, when nobody can answer", async () => {
    duties.set("answers-in-auto-mode", undefined);
    duties.set("reviews", undefined);

    const { decision } = await decisions.open(await stageThreadOn(inAutoMode()), DRAFT, {
      topic: "review-and-quality",
    });

    expect(decision.putTo).toBeUndefined();
    expect(decision.autoMode).toMatchObject({ duty: undefined, passedOver: [] });
  });

  it("is put to nobody when the Task isn't in Auto mode, or the Thread isn't a Stage's", async () => {
    const notInAutoMode = await decisions.open(await stageThreadOn(randomUUID()), DRAFT);
    const notAStage = await decisions.open(
      await stageThreadOn(inAutoMode(), { stageThread: false }),
      DRAFT,
    );

    for (const { decision } of [notInAutoMode, notAStage]) {
      expect(decision.putTo).toBeUndefined();
      expect(decision.autoMode).toBeUndefined();
    }
  });

  it("keeps a putTo the caller named, and routes no approval or request", async () => {
    const named = await decisions.open(await stageThreadOn(inAutoMode()), DRAFT, {
      putTo: "devops",
    });
    const request = await decisions.open(await stageThreadOn(inAutoMode()), {
      ...DRAFT,
      kind: "request",
      questions: [{ kind: "open", question: "Install it?", why: "The build needs it." }],
    });

    expect(named.decision.putTo).toBe("devops");
    expect(named.decision.autoMode).toBeUndefined();
    expect(request.decision.putTo).toBeUndefined();
    expect(request.decision.autoMode).toBeUndefined();
  });

  it("is kept in the Task's History records, with who it was put to", async () => {
    const taskId = inAutoMode();
    await decisions.open(await stageThreadOn(taskId), DRAFT, { topic: "the-machine" });

    await expect(decisions.autoModeRecordsOn(taskId)).resolves.toEqual([
      {
        decisionId: expect.any(String),
        at: expect.any(Date),
        topicWords: "the machine",
        putTo: "Name of devops",
        passedOn: [],
        answered: undefined,
        question: expect.any(String),
        choice: undefined,
        closedAt: undefined,
      },
    ]);
  });

  it("keeps in History whom it was put to after they passed it on to the user", async () => {
    const taskId = inAutoMode();
    const { decision } = await decisions.open(await stageThreadOn(taskId), DRAFT, {
      topic: "the-machine",
    });
    await repository.update(decision.threadId, (latest) =>
      passDecisionOn(latest, {
        decisionId: decision.id,
        by: "devops",
        to: undefined,
        reason: "It installs a system package.",
        passedOnAt: new Date(),
        critical: "the-machine",
      }),
    );

    const [record] = await decisions.autoModeRecordsOn(taskId);

    expect(record).toMatchObject({
      putTo: "Name of devops",
      passedOn: [{ name: "Name of devops", criticalWords: "anything that changes the machine" }],
    });
  });
});

/** The Planner's own Thread on the Task, in which it plans it unless `plans` is false. */
async function planningThreadOn(
  taskId: string,
  { plans = true }: { plans?: boolean } = {},
): Promise<string> {
  const sessionId = randomUUID();
  await repository.add(
    aThread({
      id: randomUUID(),
      home: { kind: "task", taskId },
      roleKey: "planner",
      session: { ...SESSION, id: sessionId, roleKey: "planner" },
    }),
  );
  if (plans) plannedBy.set(taskId, "planner");
  return sessionId;
}

describe("a Decision while planning in Auto mode", () => {
  beforeEach(() => {
    for (const duty of DUTIES) duties.set(duty.key, duty.defaultRoleKey ?? undefined);
    duties.notConsultants.clear();
  });

  it("in the Task's planning Thread goes to the holder of its topic's duty", async () => {
    const { decision } = await decisions.open(await planningThreadOn(inAutoMode()), DRAFT, {
      topic: "design-and-architecture",
    });

    expect(decision).toMatchObject({
      putTo: "cto",
      autoMode: { topic: "design-and-architecture", duty: "answers-in-auto-mode", passedOver: [] },
    });
  });

  it("waits on the user with Auto mode off, or in a Thread on the Task its person doesn't plan", async () => {
    const autoModeOff = await decisions.open(await planningThreadOn(randomUUID()), DRAFT);
    const notPlanning = await decisions.open(
      await planningThreadOn(inAutoMode(), { plans: false }),
      DRAFT,
    );

    for (const { decision } of [autoModeOff, notPlanning]) {
      expect(decision.putTo).toBeUndefined();
      expect(decision.autoMode).toBeUndefined();
    }
  });

  it("passes the Planner over as the asker", async () => {
    duties.set("answers-in-auto-mode", "planner");

    const { decision } = await decisions.open(await planningThreadOn(inAutoMode()), DRAFT);

    expect(decision.putTo).toBeUndefined();
    expect(decision.autoMode).toMatchObject({
      duty: undefined,
      passedOver: [{ roleKey: "planner", why: PASSED_OVER_AS_ASKER }],
    });
  });

  it("waits on the user, recorded in the Task's History, when nobody can answer", async () => {
    duties.set("answers-in-auto-mode", undefined);
    const taskId = inAutoMode();

    const { decision } = await decisions.open(await planningThreadOn(taskId), DRAFT);

    expect(decision.putTo).toBeUndefined();
    expect(decision.autoMode).toMatchObject({ duty: undefined, passedOver: [] });
    await expect(decisions.autoModeRecordsOn(taskId)).resolves.toMatchObject([
      { decisionId: decision.id, putTo: undefined, topicWords: "anything else" },
    ]);
  });

  it("counts a routed Decision as awaiting the user's answer, and a call put to a person by name not", async () => {
    const taskId = inAutoMode();

    await decisions.open(await planningThreadOn(taskId), DRAFT, { putTo: "devops" });
    const withACall = await decisions.awaitingTheUsersAnswerOn(taskId);
    await decisions.open(await planningThreadOn(taskId), DRAFT);

    expect(withACall).toBe(0);
    await expect(decisions.awaitingTheUsersAnswerOn(taskId)).resolves.toBe(1);
  });

  it("in an Initiative's planning Thread follows the named Task's Auto mode", async () => {
    const { sessionId } = await onInitiative(randomUUID(), "planning");
    const taskInAutoMode = inAutoMode();

    const routed = await decisions.open(sessionId, DRAFT, { taskId: taskInAutoMode });
    const notRouted = await decisions.open(sessionId, DRAFT, { taskId: randomUUID() });

    expect(routed.decision).toMatchObject({ putTo: "cto", taskId: taskInAutoMode });
    expect(notRouted.decision.putTo).toBeUndefined();
    expect(notRouted.decision.autoMode).toBeUndefined();
    await expect(decisions.autoModeRecordsOn(taskInAutoMode)).resolves.toMatchObject([
      { decisionId: routed.decision.id, putTo: "Name of cto" },
    ]);
  });

  it("in an Initiative's planning Thread on no Task follows the Initiative's Auto mode, kept in its History", async () => {
    const initiativeId = randomUUID();
    autoModeInitiatives.add(initiativeId);
    const inAutoModeOne = await onInitiative(initiativeId, "planning");
    const offOne = await onInitiative(randomUUID(), "planning");

    const routed = await decisions.open(inAutoModeOne.sessionId, DRAFT);
    const notRouted = await decisions.open(offOne.sessionId, DRAFT);

    expect(routed.decision).toMatchObject({ putTo: "cto", taskId: undefined });
    expect(notRouted.decision.putTo).toBeUndefined();
    await expect(decisions.autoModeRecordsOnInitiative(initiativeId)).resolves.toMatchObject([
      { decisionId: routed.decision.id, putTo: "Name of cto" },
    ]);
  });

  it("is never routed in the shaping Thread, even with the Initiative in Auto mode", async () => {
    const initiativeId = randomUUID();
    autoModeInitiatives.add(initiativeId);
    const { sessionId } = await onInitiative(initiativeId, "shaping");

    const { decision } = await decisions.open(sessionId, DRAFT);

    expect(decision.putTo).toBeUndefined();
    expect(decision.autoMode).toBeUndefined();
  });
});
