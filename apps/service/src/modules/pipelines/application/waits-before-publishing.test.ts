import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SIGNED_IN_FOR_TESTS } from "../../../platform/http/signed-in-requests.fixtures.js";
import { userOf } from "../../../platform/http/signed-in-requests.js";
import { GateRefused } from "../domain/gate-refused.js";
import { READY_TO_PUBLISH_KEY } from "../domain/ready-to-publish-gate.js";
import { ENDED_FAILED, plainRoute } from "../domain/route.js";
import type { Stage } from "../domain/stage.js";
import {
  ONLY_THE_USER_PUBLISHES,
  withWaitBeforePublishing,
} from "../domain/wait-before-publishing.js";
import {
  aDoneResult,
  anAgentSession,
  anAgentStage,
  runsOf,
  startPipelinesApplication,
  type PipelinesApplication,
} from "../pipelines-application.fixtures.js";
import { aTaskRecord } from "../ports/pipelines-ports.fixtures.js";
import { StageRunRepository } from "../ports/stage-run-repository.js";
import { TaskStagesRepository } from "../ports/task-stages-repository.js";
import { GateService } from "./gate-service.js";
import { StageInterpreter } from "./stage-interpreter.js";
import { TaskStagesService } from "./task-stages-service.js";
import { WaitsBeforePublishing } from "./waits-before-publishing.js";

const ANN = userOf(SIGNED_IN_FOR_TESTS);
const SECOND_WAIT = `${READY_TO_PUBLISH_KEY}-2`;
const PIPELINE_ID = "for-tests";

const draft = anAgentStage("draft");
const polish = anAgentStage("polish");
const look: Stage = { kind: "gate", key: "look", name: "Look", optional: false };
const publish = (key: string): Stage => ({ kind: "publish", key, name: key, optional: false });

let pipelines: PipelinesApplication;

beforeEach(async () => {
  const session = anAgentSession(aDoneResult());
  pipelines = await startPipelinesApplication([session, session, session]);
});

afterEach(async () => {
  await pipelines.app.close();
});

/** A started Task of a Routine, its branch changed, walked over `stages` until its walk stops. */
async function walkRoutineTask(
  stages: readonly Stage[],
  options: {
    publishing?: "waits-for-you" | "on-its-own";
    changed?: boolean;
    definitionOfDone?: readonly string[];
  } = {},
): Promise<string> {
  const { publishing = "waits-for-you", changed = true, definitionOfDone = [] } = options;
  const taskId = randomUUID();
  pipelines.records.put(taskId, aTaskRecord({ autoMode: true, definitionOfDone }));
  if (changed) pipelines.git.changes.set(taskId, "1 file changed");
  await pipelines.app.get(TaskStagesRepository, { strict: false }).save({
    taskId,
    pipelineId: PIPELINE_ID,
    stages: publishing === "waits-for-you" ? withWaitBeforePublishing(stages) : stages,
    madeAt: new Date(),
    editedForTask: false,
    trace: undefined,
  });
  pipelines.tasks.put(taskId, {
    state: "in-progress",
    pipelineId: PIPELINE_ID,
    routineRun: { publishing },
  });
  pipelines.app.get(StageInterpreter).walkInBackground(taskId);
  await walked(taskId);
  return taskId;
}

const walked = (taskId: string) => pipelines.app.get(StageInterpreter).walked(taskId);

async function letThrough(taskId: string): Promise<void> {
  await pipelines.app.get(GateService).continue(taskId, ANN);
  await walked(taskId);
}

/** Each Stage the walk ran, a wait that ended with nothing to let through as Skipped. */
async function walkOf(taskId: string): Promise<string[]> {
  return (await runsOf(pipelines, taskId)).map(({ stageKey, outcome }) =>
    outcome?.status === "done" && outcome.skipped ? `${stageKey} skipped` : stageKey,
  );
}

const stateOf = async (taskId: string) => (await pipelines.tasks.read(taskId)).state;

describe("a Task of a Routine that waits for the user", () => {
  it("waits before Publish for the user alone, in Auto mode too, and keeps the commit let through", async () => {
    const taskId = await walkRoutineTask([draft, publish("publish")]);

    expect(await walkOf(taskId)).toEqual(["draft", READY_TO_PUBLISH_KEY]);
    expect(await stateOf(taskId)).toBe("waiting-on-you");
    expect(pipelines.decisions.on(taskId)).toEqual([]);
    await expect(
      pipelines.app.get(GateService).continue(taskId, ANN, undefined, { roleKey: "cto" }),
    ).rejects.toThrow(new GateRefused([ONLY_THE_USER_PUBLISHES]));

    const { commit } = await pipelines.git.head("test-project", taskId);
    await letThrough(taskId);

    expect(await walkOf(taskId)).toEqual(["draft", READY_TO_PUBLISH_KEY, "publish"]);
    expect((await runsOf(pipelines, taskId))[1]?.gateAction).toMatchObject({
      kind: "continue",
      commit,
    });
  });

  it("waits at the Pipeline's own Gate just before Publish, never put to a person", async () => {
    const taskId = await walkRoutineTask([draft, look, publish("publish")]);

    expect(await walkOf(taskId)).toEqual(["draft", "look"]);
    expect(pipelines.decisions.on(taskId)).toEqual([]);
  });

  it("waits at the Pipeline's own Gate for the user alone when a path goes round it", async () => {
    const taskId = await walkRoutineTask([
      {
        ...draft,
        routes: [{ to: "publish", condition: ENDED_FAILED, limit: 3 }, plainRoute("look")],
      },
      { ...look, routes: [plainRoute("publish")] },
      { ...publish("publish"), routes: [plainRoute(null)] },
    ]);

    expect(await walkOf(taskId)).toEqual(["draft", "look"]);
    expect(await stateOf(taskId)).toBe("waiting-on-you");
    expect(pipelines.decisions.on(taskId)).toEqual([]);
  });

  it("goes on by itself with nothing to publish", async () => {
    const taskId = await walkRoutineTask([draft, publish("publish")], { changed: false });

    expect(await walkOf(taskId)).toEqual(["draft", `${READY_TO_PUBLISH_KEY} skipped`, "publish"]);
  });

  it("ends quietly with nothing published, the user's own statements left out", async () => {
    const taskId = await walkRoutineTask([draft], {
      changed: false,
      definitionOfDone: ["You check: it reads well."],
    });

    expect(await stateOf(taskId)).toBe("done");
    expect(pipelines.tasks.endedQuietly).toEqual([taskId]);
  });

  it("doesn't end quietly with changes its Pipeline doesn't publish", async () => {
    const taskId = await walkRoutineTask([draft]);

    expect(await stateOf(taskId)).toBe("done");
    expect(pipelines.tasks.endedQuietly).toEqual([]);
  });

  it("doesn't end quietly once it published, though the merge left its branch no change", async () => {
    const taskId = await walkRoutineTask([draft, publish("publish")]);
    pipelines.git.changes.delete(taskId);
    await letThrough(taskId);

    expect(await stateOf(taskId)).toBe("done");
    expect(pipelines.tasks.endedQuietly).toEqual([]);
  });

  it("waits again before a second Publish once an Agent changed the branch", async () => {
    const taskId = await walkRoutineTask([draft, publish("first"), polish, publish("second")]);
    pipelines.git.uncommitted.set(taskId, ["polished.ts"]);
    await letThrough(taskId);

    expect(await walkOf(taskId)).toEqual([
      "draft",
      READY_TO_PUBLISH_KEY,
      "first",
      "polish",
      SECOND_WAIT,
    ]);
    expect(await stateOf(taskId)).toBe("waiting-on-you");
  });

  it("doesn't wait again before a second Publish when no Agent changed the branch", async () => {
    const taskId = await walkRoutineTask([draft, publish("first"), polish, publish("second")]);
    pipelines.git.unchanged.add(taskId);
    await letThrough(taskId);

    expect((await walkOf(taskId)).slice(3)).toEqual(["polish", `${SECOND_WAIT} skipped`, "second"]);
  });

  it("can't be restarted past the wait until the user let the work through", async () => {
    const taskId = await walkRoutineTask([draft, publish("publish")]);
    const stages = await pipelines.app.get(TaskStagesService).find(taskId);
    const problemsFrom = async (stageKey: string) =>
      pipelines.app
        .get(WaitsBeforePublishing)
        .restartProblems(
          taskId,
          withWaitBeforePublishing(stages?.stages ?? []),
          await pipelines.app.get(StageRunRepository).list(taskId),
          stageKey,
        );

    expect(await problemsFrom("draft")).toEqual([]);
    expect(await problemsFrom(READY_TO_PUBLISH_KEY)).toEqual([]);
    expect(await problemsFrom("publish")).toHaveLength(1);
  });

  it("keeps the wait through an edit of its Stages", async () => {
    const taskId = await walkRoutineTask([draft, publish("publish")]);
    await pipelines.app.get(TaskStagesService).edit(taskId, [draft, publish("publish")]);

    const edited = await pipelines.app.get(TaskStagesService).find(taskId);
    expect(edited?.stages.map(({ key }) => key)).toEqual([
      "draft",
      READY_TO_PUBLISH_KEY,
      "publish",
    ]);
  });
});

describe("a Task of a Routine that publishes on its own", () => {
  it("doesn't wait", async () => {
    const taskId = await walkRoutineTask([draft, publish("publish")], { publishing: "on-its-own" });

    expect(await walkOf(taskId)).toEqual(["draft", "publish"]);
  });
});
