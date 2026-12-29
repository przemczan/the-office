import { randomUUID } from "node:crypto";
import { taskTimelineSchema } from "@the-office/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { READY_TO_PUBLISH_KEY } from "../../domain/ready-to-publish-gate.js";
import { aStageRun } from "../../domain/stage-run.fixtures.js";
import {
  anAgentStage,
  startPipelinesApplication,
  type PipelinesApplication,
} from "../../pipelines-application.fixtures.js";
import { StageRunRepository } from "../../ports/stage-run-repository.js";
import { TaskStagesRepository } from "../../ports/task-stages-repository.js";

let pipelines: PipelinesApplication | undefined;

afterEach(async () => {
  await pipelines?.app.close();
});

const at = (minute: number): Date => new Date(Date.UTC(2026, 11, 22, 9, minute));

async function timelineOf(
  { app }: PipelinesApplication,
  taskId: string,
): Promise<Awaited<ReturnType<typeof fetch>>> {
  return fetch(`${await app.getUrl()}/api/tasks/${taskId}/timeline`);
}

describe("GET /api/tasks/:id/timeline", () => {
  it("tells each start's stretches from the Task's runs, moves, stay in the queue and Decisions", async () => {
    pipelines = await startPipelinesApplication();
    const { app, tasks, timelineTimes, timelineDecisions } = pipelines;
    const taskId = randomUUID();
    const [implement, publishing] = [randomUUID(), randomUUID()];
    const [decisionId, threadId, consultationThreadId] = [randomUUID(), randomUUID(), randomUUID()];
    tasks.put(taskId, { state: "done", pipelineId: "for-tests" });
    await app.get(TaskStagesRepository, { strict: false }).save({
      taskId,
      pipelineId: "for-tests",
      stages: [anAgentStage("implement", { name: "Implement" })],
      madeAt: at(5),
      editedForTask: false,
      trace: undefined,
    });
    const runs = app.get(StageRunRepository, { strict: false });
    for (const run of [
      { id: implement, stageKey: "implement", number: 1, startedAt: at(10), endedAt: at(20) },
      {
        id: publishing,
        stageKey: READY_TO_PUBLISH_KEY,
        number: 2,
        startedAt: at(30),
        endedAt: at(30),
      },
    ]) {
      await runs.saveNew(aStageRun({ ...run, taskId, runEnvironmentWaits: [] }));
    }
    const by = "the user Ann";
    timelineTimes.byTask.set(taskId, {
      moves: [
        { from: undefined, to: "ready", at: at(0), by, byTheQueue: false },
        { from: "ready", to: "in-progress", at: at(10), by, byTheQueue: true },
        { from: "in-progress", to: "done", at: at(30), by, byTheQueue: false },
      ],
      queueStays: [{ joinedAt: at(4), leftAt: at(10), waits: [{ reasons: ["No desk is free."] }] }],
      publishingTask: false,
    });
    const consultant = { name: "Ada", threadId: consultationThreadId };
    timelineDecisions.byTask.set(taskId, [
      {
        id: decisionId,
        threadId,
        question: "Which page?",
        waits: [{ consultant, from: at(20), to: at(30) }],
      },
    ]);

    const response = await timelineOf(pipelines, taskId);

    expect(response.status).toBe(200);
    const { stages, starts } = taskTimelineSchema.parse(await response.json());
    expect(stages).toEqual([
      { key: "implement", name: "Implement", kind: "agent" },
      { key: READY_TO_PUBLISH_KEY, name: "Ready to publish", kind: "gate" },
    ]);
    const period = (from: number, to: number) => ({
      from: at(from).toISOString(),
      to: at(to).toISOString(),
    });
    expect(starts).toEqual([
      {
        number: 1,
        ...period(4, 30),
        running: false,
        startedOver: null,
        planning: [],
        partlyKept: false,
        stretches: [
          {
            kind: "queued",
            ...period(4, 10),
            stageKey: null,
            round: null,
            what: "No desk is free.",
            also: [],
            opens: null,
          },
          {
            kind: "working",
            ...period(10, 20),
            stageKey: "implement",
            round: 1,
            what: "Done.",
            also: [],
            opens: { kind: "run", runId: implement, stageKey: "implement" },
          },
          {
            kind: "with-consultant",
            ...period(20, 30),
            stageKey: "implement",
            round: 1,
            what: "A Consultation with Ada: “Which page?”",
            also: [],
            opens: { kind: "consultation", threadId: consultationThreadId, decisionId },
          },
        ],
      },
    ]);
  });

  it("has no start for a Task that hasn't started, and is a 404 for no such Task", async () => {
    pipelines = await startPipelinesApplication();
    const taskId = randomUUID();
    pipelines.tasks.put(taskId, { state: "ready", pipelineId: "for-tests" });

    const notStarted = await timelineOf(pipelines, taskId);

    expect(await notStarted.json()).toEqual({ stages: [], starts: [] });
    expect((await timelineOf(pipelines, randomUUID())).status).toBe(404);
  });
});
