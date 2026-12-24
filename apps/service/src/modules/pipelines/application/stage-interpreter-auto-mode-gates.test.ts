import { afterEach, describe, expect, it } from "vitest";
import { SIGNED_IN_FOR_TESTS } from "../../../platform/http/signed-in-requests.fixtures.js";
import { userOf } from "../../../platform/http/signed-in-requests.js";
import { TaskStartOvers } from "../../work/index.js";
import { PASSED_OVER_AS_WORKER, type AutoModeAnswer } from "../../people/index.domain.js";
import type { Stage } from "../domain/stage.js";
import { GateReached, SentBackFromGate } from "../domain/stage-run-events.js";
import { walkDecisionId } from "../domain/walk-decisions.js";
import {
  aDoneResult,
  anAgentSession,
  anAgentStage,
  runsOf,
  startPipelinesApplication,
  walkStages,
  type PipelinesApplication,
} from "../pipelines-application.fixtures.js";
import { aTaskRecord } from "../ports/pipelines-ports.fixtures.js";
import { GateService } from "./gate-service.js";
import { StageInterpreter } from "./stage-interpreter.js";

const ANN = userOf(SIGNED_IN_FOR_TESTS);
const REVIEWER: AutoModeAnswer = { roleKey: "reviewer", duty: "reviews", fellBack: false };

const draft = anAgentStage("draft");
const look: Stage = { kind: "gate", key: "look", name: "Look", optional: false };
const ship: Stage = {
  kind: "script",
  key: "ship",
  name: "Ship",
  optional: false,
  command: "build",
};

let pipelines: PipelinesApplication;

afterEach(async () => {
  await pipelines.app.close();
});

async function reachGate(options: { autoMode: boolean; answerer?: AutoModeAnswer }) {
  pipelines = await startPipelinesApplication([anAgentSession(aDoneResult())]);
  pipelines.people.autoModeAnswerer = options.answerer;
  pipelines.decisions.consultants.add("reviewer");
  const taskId = crypto.randomUUID();
  pipelines.records.put(taskId, aTaskRecord({ autoMode: options.autoMode }));
  await walkStages(pipelines, [draft, look, ship], taskId);
  return taskId;
}

async function walked(taskId: string): Promise<void> {
  await pipelines.app.get(StageInterpreter).walked(taskId);
}

async function gateRunOf(taskId: string) {
  return (await runsOf(pipelines, taskId)).find(({ stageKey }) => stageKey === "look");
}

function gateReached(taskId: string): GateReached | undefined {
  return pipelines.published.find(
    (event): event is GateReached => event instanceof GateReached && event.taskId === taskId,
  );
}

describe("A Gate in Auto mode", () => {
  it("opens no Decision with Auto mode off", async () => {
    const taskId = await reachGate({ autoMode: false, answerer: REVIEWER });

    expect(pipelines.decisions.on(taskId)).toEqual([]);
    expect(gateReached(taskId)).toMatchObject({ putTo: undefined, decided: false });
  });

  it("puts its choice to the Reviews holder, passing over whoever worked a Stage", async () => {
    const taskId = await reachGate({ autoMode: true, answerer: REVIEWER });

    const [asked] = pipelines.decisions.on(taskId);
    const gateRun = await gateRunOf(taskId);
    expect(asked).toMatchObject({
      id: walkDecisionId(gateRun?.id ?? "", "gate"),
      putTo: "reviewer",
      autoMode: { topic: "review-and-quality", duty: "reviews", excluding: ["developer"] },
    });
    expect(asked?.draft.options).toEqual(["Continue", 'Send back to "draft"']);
    expect(asked?.draft.attachments).toEqual(["a-1"]);
    expect(pipelines.people.autoModeCalls).toEqual([
      [{ roleKey: "developer", why: PASSED_OVER_AS_WORKER }],
    ]);
    expect(gateReached(taskId)).toMatchObject({ putTo: "reviewer", decided: true });
    expect(gateRun?.decisions).toHaveLength(1);
  });

  it("goes on past the Gate as the person's Continue, naming them", async () => {
    const taskId = await reachGate({ autoMode: true, answerer: REVIEWER });
    const [asked] = pipelines.decisions.on(taskId);

    await pipelines.app
      .get(StageInterpreter)
      .takeAnswer(taskId, asked?.id ?? "", { kind: "option", option: 0, answeredBy: "reviewer" });
    await walked(taskId);

    expect((await gateRunOf(taskId))?.gateAction).toEqual({
      kind: "continue",
      person: { roleKey: "reviewer", inAutoMode: true },
    });
    expect((await runsOf(pipelines, taskId)).at(-1)).toMatchObject({
      stageKey: "ship",
      outcome: { status: "done" },
    });
  });

  it("leaves the user's own statements to them when a person continues in their place", async () => {
    const taskId = await reachGate({ autoMode: true, answerer: REVIEWER });
    const yours = "You check: it reads well on your phone";
    const record = aTaskRecord({ autoMode: true });
    pipelines.records.put(taskId, {
      ...record,
      definitionOfDone: [...record.definitionOfDone, yours],
    });
    const [asked] = pipelines.decisions.on(taskId);

    await pipelines.app
      .get(StageInterpreter)
      .takeAnswer(taskId, asked?.id ?? "", { kind: "option", option: 0, answeredBy: "reviewer" });
    await walked(taskId);

    expect(pipelines.tasks.leftToCheck.get(taskId)).toEqual([
      { number: 3, statement: yours, reason: "yours", why: undefined },
    ]);
  });

  it("sends the work back with the person's comment as feedback", async () => {
    const taskId = await reachGate({ autoMode: true, answerer: REVIEWER });
    const [asked] = pipelines.decisions.on(taskId);

    await pipelines.app.get(StageInterpreter).takeAnswer(taskId, asked?.id ?? "", {
      kind: "option",
      option: 1,
      guidance: "Rename it.",
      answeredBy: "reviewer",
    });
    await walked(taskId);

    expect((await gateRunOf(taskId))?.gateAction).toEqual({
      kind: "send-back",
      stageKey: "draft",
      feedback: "Rename it.",
      person: { roleKey: "reviewer", inAutoMode: true },
    });
  });

  it("takes words as feedback to the last Agent Stage before the Gate", async () => {
    const taskId = await reachGate({ autoMode: true, answerer: REVIEWER });
    const [asked] = pipelines.decisions.on(taskId);

    await pipelines.app.get(StageInterpreter).takeAnswer(taskId, asked?.id ?? "", {
      kind: "free-answer",
      text: "Cover the empty case.",
      answeredBy: "reviewer",
    });
    await walked(taskId);

    expect((await gateRunOf(taskId))?.gateAction).toMatchObject({
      kind: "send-back",
      stageKey: "draft",
      feedback: "Cover the empty case.",
    });
  });

  it("acts as the user when they answer the Decision themselves", async () => {
    const taskId = await reachGate({ autoMode: true, answerer: REVIEWER });
    const [asked] = pipelines.decisions.on(taskId);

    await pipelines.app.get(StageInterpreter).takeAnswer(taskId, asked?.id ?? "", {
      kind: "option",
      option: 0,
      answeredByUser: { userId: ANN.userId, name: ANN.name },
    });
    await walked(taskId);

    expect((await gateRunOf(taskId))?.gateAction).toMatchObject({
      kind: "continue",
      byUser: { userId: ANN.userId },
    });
  });

  it("falls back to the CTO, excluding whoever worked a Stage", async () => {
    const cto: AutoModeAnswer = { roleKey: "cto", duty: "answers-in-auto-mode", fellBack: true };
    const taskId = await reachGate({ autoMode: true, answerer: cto });

    const [asked] = pipelines.decisions.on(taskId);
    expect(asked).toMatchObject({
      putTo: "cto",
      autoMode: { fellBack: true, excluding: ["developer"] },
    });
  });

  it("opens its Decision once when the walk reaches the Gate again", async () => {
    const taskId = await reachGate({ autoMode: true, answerer: REVIEWER });

    await walked(taskId);

    expect(pipelines.decisions.on(taskId)).toHaveLength(1);
  });

  it("waits on the user, saying so, when nobody can decide", async () => {
    const taskId = await reachGate({ autoMode: true });

    const [asked] = pipelines.decisions.on(taskId);
    expect(asked?.putTo).toBeUndefined();
    expect(asked?.autoMode).toMatchObject({ fellBack: false, passedOver: [] });
    expect(gateReached(taskId)).toMatchObject({ putTo: undefined, decided: true });
  });

  it("closes the Decision when the user acts at the Gate themselves", async () => {
    const taskId = await reachGate({ autoMode: true, answerer: REVIEWER });
    const [asked] = pipelines.decisions.on(taskId);

    await pipelines.app.get(GateService).continue(taskId, ANN);
    await walked(taskId);

    expect([...pipelines.decisions.closed.keys()]).toEqual([asked?.id]);
  });

  it("keeps the user's own action when the person's answer comes after it", async () => {
    const taskId = await reachGate({ autoMode: true, answerer: REVIEWER });
    const [asked] = pipelines.decisions.on(taskId);
    await pipelines.app.get(GateService).continue(taskId, ANN);
    await walked(taskId);

    await pipelines.app.get(StageInterpreter).takeAnswer(taskId, asked?.id ?? "", {
      kind: "option",
      option: 1,
      guidance: "Rename it.",
      answeredBy: "reviewer",
    });
    await walked(taskId);

    expect((await gateRunOf(taskId))?.gateAction).toMatchObject({ kind: "continue" });
    expect(pipelines.published.some((event) => event instanceof SentBackFromGate)).toBe(false);
  });

  it("closes the Decision on Start over", async () => {
    const taskId = await reachGate({ autoMode: true, answerer: REVIEWER });
    const [asked] = pipelines.decisions.on(taskId);

    await pipelines.app
      .get(TaskStartOvers)
      .registered.startOver(taskId, { resetBranch: false, by: ANN });

    expect([...pipelines.decisions.closed.keys()]).toEqual([asked?.id]);
  });

  it("leaves a Gate waiting before Auto mode was turned on to the user", async () => {
    const taskId = await reachGate({ autoMode: false, answerer: REVIEWER });
    pipelines.records.put(taskId, aTaskRecord({ autoMode: true }));

    await pipelines.app.get(StageInterpreter).walked(taskId);

    expect(pipelines.decisions.on(taskId)).toEqual([]);
  });
});
