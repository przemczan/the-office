import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { EventBus } from "../../../platform/events/event-bus.js";
import { TaskParked, TaskResumed } from "../../work/index.js";
import {
  aDoneResult,
  anAgentSession,
  runsOf,
  startPipelinesApplication,
  walkStages,
  type PipelinesApplication,
} from "../pipelines-application.fixtures.js";
import type { StartedTask } from "../ports/started-tasks.js";
import { StageInterpreter } from "./stage-interpreter.js";
import { TaskStagesService } from "./task-stages-service.js";
import { implement, review } from "../stage-interpreter-stop.fixtures.js";

let pipelines: PipelinesApplication;

const OFFICE_ENGINE = "claude-code";
const ROUTINE_TASK: Partial<StartedTask> = { routineRun: { publishing: "on-its-own" } };

afterEach(async () => {
  await pipelines.app.close();
});

/** The Routine's cap parks the Task, as Work announces it. */
async function park(taskId: string): Promise<void> {
  pipelines.tasks.put(taskId, {
    state: "parked",
    pipelineId: "for-tests",
    routineRun: { publishing: "on-its-own", parkedByCap: "resume-to-queue" },
  });
  await pipelines.app
    .get(EventBus)
    .publish(new TaskParked(taskId, "in-progress", [], undefined, true));
}

/** The queue starts the resume, as Work announces it, waiting for the walk it starts. */
async function resume(taskId: string): Promise<void> {
  pipelines.tasks.put(taskId, {
    state: "in-progress",
    pipelineId: "for-tests",
    ...ROUTINE_TASK,
  });
  await pipelines.app.get(EventBus).publish(new TaskResumed(taskId));
  await pipelines.app.get(StageInterpreter, { strict: false }).walked(taskId);
}

describe("A Routine's cap (spec §2.20, Parked by the cap)", () => {
  it("holds the Stage once the Agent's turn ends, its edits kept, and it goes on after the resume", async () => {
    pipelines = await startPipelinesApplication([
      anAgentSession(aDoneResult()),
      anAgentSession(aDoneResult()),
      anAgentSession(aDoneResult()),
    ]);
    const taskId = randomUUID();
    pipelines.git.uncommitted.set(taskId, ["src/dialog.ts"]);
    pipelines.stageThreads.whileTurnRuns = () => {
      pipelines.stageThreads.whileTurnRuns = undefined;
      void park(taskId);
    };

    await walkStages(pipelines, [implement, review], taskId, ROUTINE_TASK);

    const [parked, ...more] = await runsOf(pipelines, taskId);
    expect(parked?.outcome).toEqual({
      status: "failed",
      error:
        "Parked, as the engine's use passed the Routine's cap. The Stage's uncommitted edits stay in the worktree for it to go on with.",
      interrupted: "pause",
      heldByRoutineCap: true,
    });
    expect(more).toEqual([]);
    expect(pipelines.stageThreads.interrupted).toEqual([]);
    expect(pipelines.git.discarded).toEqual([]);

    await resume(taskId);

    const again = pipelines.stageThreads.requests[1];
    expect(again?.previousThreadId).toBe(parked?.threadId);
    expect(again?.work).toContain("## Parked by the Routine's cap");
    expect(again?.work).not.toContain("paused this Stage");
    expect((await pipelines.tasks.read(taskId)).state).toBe("done");
  });

  it("parks the Task before its next Agent Stage, which goes on after the resume", async () => {
    pipelines = await startPipelinesApplication([anAgentSession(aDoneResult())]);
    pipelines.routineCaps.passed.add(OFFICE_ENGINE);
    pipelines.routineCaps.hold = park;

    const taskId = await walkStages(pipelines, [implement], undefined, ROUTINE_TASK);

    expect(await runsOf(pipelines, taskId)).toEqual([]);
    expect(pipelines.routineCaps.asked).toEqual([{ taskId, engineId: OFFICE_ENGINE }]);
    expect((await pipelines.tasks.read(taskId)).state).toBe("parked");

    pipelines.routineCaps.passed.clear();
    await resume(taskId);

    expect((await runsOf(pipelines, taskId)).map(({ outcome }) => outcome?.status)).toEqual([
      "done",
    ]);
  });

  it("parks the Task with its Stages free, which Restart from… takes while holding the Task", async () => {
    pipelines = await startPipelinesApplication([anAgentSession(aDoneResult())]);
    pipelines.routineCaps.passed.add(OFFICE_ENGINE);
    const taskStages = pipelines.app.get(TaskStagesService, { strict: false });
    let tellParking!: (taskId: string) => void;
    const parking = new Promise<string>((resolve) => (tellParking = resolve));
    // Begun outside the walk, so it holds none of the walk's locks.
    const restarting = parking.then((taskId) => taskStages.holding(taskId, async () => undefined));
    pipelines.routineCaps.hold = async (taskId) => {
      tellParking(taskId);
      await restarting;
      await park(taskId);
    };

    const taskId = await walkStages(pipelines, [implement], undefined, ROUTINE_TASK);

    expect((await pipelines.tasks.read(taskId)).state).toBe("parked");
  });

  it("asks before each Agent Stage", async () => {
    pipelines = await startPipelinesApplication([
      anAgentSession(aDoneResult()),
      anAgentSession(aDoneResult()),
    ]);

    const taskId = await walkStages(pipelines, [implement, review], undefined, ROUTINE_TASK);

    const asked = { taskId, engineId: OFFICE_ENGINE };
    expect(pipelines.routineCaps.asked).toEqual([asked, asked]);
    expect((await pipelines.tasks.read(taskId)).state).toBe("done");
  });

  it("asks nothing of a Task no Routine made", async () => {
    pipelines = await startPipelinesApplication([anAgentSession(aDoneResult())]);
    pipelines.routineCaps.passed.add(OFFICE_ENGINE);

    const taskId = await walkStages(pipelines, [implement]);

    expect(pipelines.routineCaps.asked).toEqual([]);
    expect((await pipelines.tasks.read(taskId)).state).toBe("done");
  });
});
