import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { builtInPipelines, PUBLISH_A_BRANCH_PIPELINE } from "../domain/built-in-pipelines.js";
import { plainRoute } from "../domain/route.js";
import type { Stage } from "../domain/stage.js";
import {
  anAgentStage,
  runsOf,
  startPipelinesApplication,
  type PipelinesApplication,
} from "../pipelines-application.fixtures.js";
import { aTaskRecord } from "../ports/pipelines-ports.fixtures.js";
import { TaskStagesRepository } from "../ports/task-stages-repository.js";
import { StageInterpreter } from "./stage-interpreter.js";
import { TaskStagesService } from "./task-stages-service.js";

/** The built-in Publish a branch Pipeline: Tests → Review the diff → Publish. */
const stages = builtInPipelines.find(({ id }) => id === PUBLISH_A_BRANCH_PIPELINE)!.stages;
const LEFT_UNTICKED = "Left unticked when the Task was made.";

let pipelines: PipelinesApplication;

afterEach(async () => {
  await pipelines.app.close();
});

/**
 * Starts a Publish a branch Task on the built-in Pipeline with the Stages of `unticked` left unticked, as Work
 * makes it: its Definition of Done empty, so only the Stages decide where it goes.
 */
async function startPublishingABranch(unticked: readonly string[]): Promise<string> {
  const taskId = randomUUID();
  await saveStages(taskId, stages);
  pipelines.records.put(taskId, aTaskRecord({ definitionOfDone: [] }));
  pipelines.tasks.put(taskId, {
    state: "in-progress",
    pipelineId: PUBLISH_A_BRANCH_PIPELINE,
    madeFor: "publish-branch",
    publishBranch: { skippedStageKeys: unticked },
  });
  const interpreter = pipelines.app.get(StageInterpreter, { strict: false });
  interpreter.walkInBackground(taskId);
  await interpreter.walked(taskId);
  return taskId;
}

/** The Task's own Stages, as Start copies them from the Pipeline. */
async function saveStages(taskId: string, own: readonly Stage[]): Promise<void> {
  await pipelines.app.get(TaskStagesRepository, { strict: false }).save({
    taskId,
    pipelineId: PUBLISH_A_BRANCH_PIPELINE,
    stages: own,
    madeAt: new Date(),
    editedForTask: false,
    trace: undefined,
  });
}

async function outcomesOf(taskId: string) {
  return (await runsOf(pipelines, taskId)).map(({ stageKey, outcome }) => [
    stageKey,
    outcome?.status === "done" ? (outcome.skipped ? "skipped" : "done") : outcome?.status,
  ]);
}

describe("A Publish a branch Task's Stages left unticked", () => {
  it("end Skipped as the walk reaches them, running nothing, so with nothing ticked only Publish runs", async () => {
    pipelines = await startPipelinesApplication();

    const taskId = await startPublishingABranch(["tests", "review-the-diff", "publish"]);

    expect(await outcomesOf(taskId)).toEqual([
      ["tests", "skipped"],
      ["review-the-diff", "skipped"],
      ["publish", "done"],
    ]);
    const [tests, review, publish] = await runsOf(pipelines, taskId);
    expect(tests?.outcome).toEqual({ status: "done", summary: LEFT_UNTICKED, skipped: true });
    expect(review?.outcome).toMatchObject({ summary: LEFT_UNTICKED, skipped: true });
    expect(review?.gateAction).toBeUndefined();
    expect(publish?.outcome).toMatchObject({ status: "done", publishResult: "published" });
    expect(pipelines.commands.ran).toEqual([]);
    expect(pipelines.publishing.published).toHaveLength(1);
    const progress = await pipelines.app.get(TaskStagesService).progress(taskId);
    expect(progress?.stages.slice(0, 2).map(({ state }) => state)).toEqual(["skipped", "skipped"]);
  });

  it("leave the ticked ones to run: an unticked Tests is passed by and the Task waits at the Gate", async () => {
    pipelines = await startPipelinesApplication();

    const taskId = await startPublishingABranch(["tests"]);

    expect(await outcomesOf(taskId)).toEqual([
      ["tests", "skipped"],
      ["review-the-diff", "done"],
    ]);
    expect(pipelines.commands.ran).toEqual([]);
    expect(pipelines.tasks.changes.at(-1)).toEqual({ taskId, state: "waiting-on-you" });
  });

  it("need nobody and no command: an unticked Agent Stage is no vacant Role, an unticked Tests no missing `test` command", async () => {
    pipelines = await startPipelinesApplication();
    pipelines.projects.projects.push({
      id: "test-project",
      name: "Site",
      defaultPipeline: PUBLISH_A_BRANCH_PIPELINE,
      commands: [],
    });
    const look = anAgentStage("look", { role: "nobody", routes: [plainRoute("tests")] });
    const taskId = randomUUID();
    await saveStages(taskId, [look, ...stages]);
    const service = pipelines.app.get(TaskStagesService);
    const madeWith = (unticked: readonly string[]) =>
      pipelines.tasks.put(taskId, {
        state: "ready",
        pipelineId: PUBLISH_A_BRANCH_PIPELINE,
        madeFor: "publish-branch",
        publishBranch: { skippedStageKeys: unticked },
      });
    const missingCommands = async () =>
      (await service.check(taskId, stages)).filter(({ text }) => text.includes("has no"));

    madeWith(["look", "tests"]);
    expect(await service.staffingProblems(taskId)).toEqual([]);
    expect(await missingCommands()).toEqual([]);

    madeWith([]);
    expect(await service.staffingProblems(taskId)).not.toEqual([]);
    expect(await missingCommands()).not.toEqual([]);
  });

  it("run as any other Task's when it isn't a Publish a branch Task", async () => {
    pipelines = await startPipelinesApplication();
    const taskId = randomUUID();
    pipelines.tasks.put(taskId, { state: "in-progress", pipelineId: PUBLISH_A_BRANCH_PIPELINE });
    await saveStages(taskId, stages);
    pipelines.records.put(taskId, aTaskRecord({ definitionOfDone: [] }));
    const interpreter = pipelines.app.get(StageInterpreter, { strict: false });
    interpreter.walkInBackground(taskId);
    await interpreter.walked(taskId);

    expect(await outcomesOf(taskId)).toEqual([
      ["tests", "done"],
      ["review-the-diff", "done"],
    ]);
  });
});

describe("A Publish a branch Task's Publish", () => {
  it("publishes by Publish a branch, running no before or after publishing line", async () => {
    pipelines = await startPipelinesApplication();
    pipelines.commands.publishingLineSet.beforePublishingCommand = "npx changeset version";
    pipelines.commands.publishingLineSet.afterPublishingCommand = "gh workflow run release.yml";
    pipelines.publishing.publications.push({
      kind: "merged",
      branch: "feature/devices",
      into: { remote: "origin", branch: "release" },
      commit: "c".repeat(40),
      subject: "Add devices",
      head: "d".repeat(40),
      baseTakenIn: "by-merge",
    });

    const taskId = await startPublishingABranch(["tests", "review-the-diff"]);

    const publish = (await runsOf(pipelines, taskId)).at(-1);
    expect(publish?.outcome).toMatchObject({ status: "done", publishResult: "published" });
    expect(publish?.commandRuns).toEqual([]);
    expect(pipelines.commands.publishingLinesRan).toEqual([]);
    expect(pipelines.publishing.published).toHaveLength(1);
  });

  it("ends Conflict, naming the target and the files, when the merge would conflict", async () => {
    pipelines = await startPipelinesApplication();
    const base = { remote: "origin", branch: "release" };
    pipelines.publishing.publications.push({
      kind: "base-moved",
      error: "feature/devices conflicts with release.",
      base,
      conflictedFiles: ["a.ts", "b.ts"],
    });

    const taskId = await startPublishingABranch(["tests", "review-the-diff"]);

    const publish = (await runsOf(pipelines, taskId)).at(-1);
    expect(publish?.outcome).toMatchObject({
      status: "failed",
      publishResult: "conflict",
      baseMoved: { baseBranch: "release", conflictedFiles: ["a.ts", "b.ts"] },
    });
    expect(pipelines.commands.publishingLinesRan).toEqual([]);
  });

  it("ends Failed when Publish refuses", async () => {
    pipelines = await startPipelinesApplication();
    pipelines.publishing.publications.push({
      kind: "failed",
      error: "The Target branch release is checked out in /work/main.",
    });

    const taskId = await startPublishingABranch(["tests", "review-the-diff"]);

    expect((await runsOf(pipelines, taskId)).at(-1)?.outcome).toMatchObject({
      status: "failed",
      publishResult: "failed",
    });
  });

  it("goes when the Task is dropped, its worktree removed and its source branch left", async () => {
    pipelines = await startPipelinesApplication();
    const taskId = await startPublishingABranch(["tests"]);

    await pipelines.tasks.drop(taskId, { kind: "user", user: null });

    expect(pipelines.git.removedWorktrees).toEqual([taskId]);
    expect(pipelines.git.commits).toEqual([]);
  });
});
