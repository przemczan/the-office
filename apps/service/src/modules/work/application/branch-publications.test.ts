import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  PUBLISH_BRANCH_ACTION,
  publishBranchAnswerSchema,
  publishBranchChoicesSchema,
  workRefusalSchema,
} from "@the-office/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../engine/index.fixtures.js";
import { OfficeToolRegistry } from "../../engine/index.js";
import { PipelineLibrary } from "../../pipelines/index.js";
import type { Author } from "../domain/author.js";
import { PUBLISH_A_BRANCH_PIPELINE } from "../domain/branch-publication.js";
import { orderAfter } from "../domain/manual-order.js";
import type { PipelineCommands } from "../domain/pipeline-commands.js";
import type { OverlapChoice } from "../domain/queue.js";
import type { Task, TaskState } from "../domain/task.js";
import { TaskCreated } from "../domain/task-events.js";
import { createTaskMadeFor } from "../domain/task-made-for.js";
import { TaskRefused } from "../domain/task-refused.js";
import { ANN_LEE } from "../domain/work.fixtures.js";
import { KnownPipelines } from "../ports/known-pipelines.js";
import {
  KnownProjectsForTests,
  ProjectBranchPublicationsForTests,
  ProjectWorktreesForTests,
} from "../ports/work-ports.fixtures.js";
import { TaskRepository } from "../ports/task-repository.js";
import {
  sendJson,
  startWorkApplication,
  type WorkApplication,
} from "../work-application.fixtures.js";
import { BranchPublications, type BranchPublicationAsked } from "./branch-publications.js";
import { HeldBranches } from "./held-branches.js";
import { StartService } from "./start-service.js";
import { TaskService } from "./task-service.js";

/** Start as a test answers it: queued, or refused with `refusal`; every call kept. */
class StartForTests {
  readonly starts: { readonly id: string; readonly by: Author }[] = [];
  refusal: readonly string[] | undefined;

  async start(id: string, _onOverlap: OverlapChoice, by: Author): Promise<{ kind: "queued" }> {
    this.starts.push({ id, by });
    if (this.refusal) throw new TaskRefused(this.refusal);
    return { kind: "queued" };
  }
}

/** The built-in Publish a branch Pipeline as the library seeds it: Tests → Review the diff → Publish. */
const PUBLISH_A_BRANCH: PipelineCommands = {
  name: "Publish a branch",
  keys: ["test"],
  hasGate: true,
  broken: [],
  stages: [
    { key: "tests", name: "Tests", kind: "script", commandKeys: ["test"] },
    { key: "review-the-diff", name: "Review the diff", kind: "gate", commandKeys: [] },
    { key: "publish", name: "Publish", kind: "publish", commandKeys: [] },
  ],
};
const NO_PUBLISH_STAGE = "no-publish-stage";

let officeData: string;
let work: WorkApplication;
const starting = new StartForTests();

beforeAll(async () => {
  officeData = await mkdtemp(join(tmpdir(), "office-branch-publications-"));
  work = await startWorkApplication(officeData, [
    { provide: StartService, useValue: starting },
    {
      provide: KnownPipelines,
      useFactory: (library: PipelineLibrary) =>
        Object.assign(Object.create(library) as PipelineLibrary, {
          commandsNamedBy: async (id: string) =>
            id === PUBLISH_A_BRANCH_PIPELINE
              ? PUBLISH_A_BRANCH
              : id === NO_PUBLISH_STAGE
                ? {
                    ...PUBLISH_A_BRANCH,
                    name: "Checks only",
                    stages: PUBLISH_A_BRANCH.stages?.slice(0, 2),
                  }
                : library.commandsNamedBy(id),
        }),
      inject: [PipelineLibrary],
    },
  ]);
});

afterAll(async () => {
  await work.app.close();
  await rm(officeData, { recursive: true, force: true });
});

beforeEach(() => {
  starting.starts.length = 0;
  starting.refusal = undefined;
  const repository = work.app.get(ProjectBranchPublicationsForTests);
  repository.checked.length = 0;
  repository.refusals.clear();
  work.app.get(ProjectWorktreesForTests).failure = undefined;
});

const publications = () => work.app.get(BranchPublications);

/** A request to merge feature/export into main, squashed, in a Project of its own. */
function asked(fields: Partial<BranchPublicationAsked> = {}): BranchPublicationAsked {
  return {
    projectId: randomUUID(),
    sourceBranch: "feature/export",
    targetBranch: "main",
    action: "merge",
    commits: "squash",
    commitMessage: "Export usage as CSV",
    ...fields,
  };
}

/** A Task The Office made in the Project, moved to `state`, whose own branch is `office/<id>`. */
async function aTaskIn(projectId: string, state: TaskState, title: string): Promise<Task> {
  const { task } = await work.app
    .get(TaskRepository)
    .create((takenOrders) =>
      createTaskMadeFor(
        randomUUID(),
        projectId,
        { madeFor: "onboard", title, pipelineId: "quick-fix", plan: "Plan", definitionOfDone: [] },
        { order: orderAfter(takenOrders), createdBy: ANN_LEE },
        new Date(),
      ),
    );
  if (state === "ready") return task;
  return (
    await work.app
      .get(TaskRepository)
      .update(task.id, (held) => ({ task: { ...held, state }, event: new TaskCreated(held) }))
  ).task;
}

describe("BranchPublications.publish", () => {
  it("makes a Publish a branch Task Ready on the Project's Pipeline, opens its worktree and starts it", async () => {
    const request = asked();

    const { task, startRefusal } = await publications().publish(request, ANN_LEE);

    expect(task).toMatchObject({
      title: "Merge `feature/export` into `main`",
      projectId: request.projectId,
      state: "ready",
      madeFor: "publish-branch",
      pipelineId: PUBLISH_A_BRANCH_PIPELINE,
      sourceBranch: "feature/export",
      targetBranch: "main",
      publishBranch: { action: "merge", commits: "squash", skippedStageKeys: [] },
      commitMessage: "Export usage as CSV",
      initiativeId: undefined,
    });
    expect(startRefusal).toBeUndefined();
    expect(work.app.get(ProjectWorktreesForTests).opened).toContain(
      `${request.projectId}/${task.id}`,
    );
    expect(starting.starts).toEqual([{ id: task.id, by: ANN_LEE }]);
    expect(work.app.get(ProjectBranchPublicationsForTests).checked).toEqual([
      {
        projectId: request.projectId,
        sourceBranch: "feature/export",
        targetBranch: "main",
        action: "merge",
        commits: "squash",
        heldTaskId: undefined,
      },
    ]);
  });

  it("skips the Stages the Project leaves unticked, or the ones left out of stagesToRun, never Publish", async () => {
    const byProject = asked();
    work.app.get(KnownProjectsForTests).publishingPipelines.set(byProject.projectId, {
      pipelineId: null,
      untickedStages: ["tests"],
    });
    const byCall = asked({ stagesToRun: ["tests"] });

    const projectTicks = await publications().publish(byProject, ANN_LEE);
    const ownTicks = await publications().publish(byCall, ANN_LEE);

    expect(projectTicks.task.publishBranch?.skippedStageKeys).toEqual(["tests"]);
    expect(projectTicks.task.plan).toContain("Left unticked, so they end Skipped: Tests.");
    expect(ownTicks.task.publishBranch?.skippedStageKeys).toEqual(["review-the-diff"]);
  });

  it("leaves the Task Ready with Start's reasons when Start refuses it", async () => {
    starting.refusal = ["The fire alarm is on."];

    const { task, startRefusal } = await publications().publish(asked(), ANN_LEE);

    expect(task.state).toBe("ready");
    expect(startRefusal).toEqual(["The fire alarm is on."]);
  });

  it("leaves it Ready, saying why, when its worktree can't be made", async () => {
    work.app.get(ProjectWorktreesForTests).failure = new Error("feature/export is gone.");

    const { task, startRefusal } = await publications().publish(asked(), ANN_LEE);

    expect(task.state).toBe("ready");
    expect(startRefusal).toEqual([
      "The Publish a branch Task's worktree couldn't be made: feature/export is gone.",
    ]);
    expect(starting.starts).toEqual([]);
  });

  it("refuses with every reason, Work's and the repository's, making nothing", async () => {
    const request = asked({ commitMessage: "  ", sourceBranch: "release" });
    await publications().publish({ ...request, commits: "keep" }, ANN_LEE);
    work.app
      .get(ProjectBranchPublicationsForTests)
      .refusals.set("release", ["release has diverged from origin/release."]);
    starting.starts.length = 0;

    await expect(publications().publish(request, ANN_LEE)).rejects.toThrow(
      new TaskRefused([
        "Write a commit message.",
        "Merge `release` into `main` is already publishing release.",
        "release has diverged from origin/release.",
      ]),
    );
    expect(starting.starts).toEqual([]);
  });

  it("refuses a Ready Task's own branch, and a branch a started Task works on", async () => {
    const request = asked();
    const ready = await aTaskIn(request.projectId, "ready", "Onboard billing");
    const running = await aTaskIn(`project-${randomUUID()}`, "in-progress", "Onboard admin");

    await expect(
      publications().publish({ ...request, sourceBranch: `office/${ready.id}` }, ANN_LEE),
    ).rejects.toThrow(
      `office/${ready.id} is the branch of the Ready Task Onboard billing, which its own Pipeline is about to work on and publish.`,
    );
    await expect(
      publications().publish(
        { ...request, projectId: running.projectId, sourceBranch: `office/${running.id}` },
        ANN_LEE,
      ),
    ).rejects.toThrow(
      `Onboard admin is In progress on office/${running.id}: two writers would move one branch.`,
    );
  });

  it("passes a held Task's id with its branch, and holds that Task's ways back while it publishes", async () => {
    const request = asked();
    const held = await aTaskIn(request.projectId, "paused", "Onboard billing");

    const { task } = await publications().publish(
      { ...request, sourceBranch: `office/${held.id}` },
      ANN_LEE,
    );

    expect(work.app.get(ProjectBranchPublicationsForTests).checked[0]?.heldTaskId).toBe(held.id);
    expect(await work.app.get(TaskService).restartProblems(held.id)).toEqual([
      `${task.title} is publishing this Task's branch.`,
    ]);
    await expect(work.app.get(TaskService).resume(held.id, ANN_LEE)).rejects.toThrow(
      `${task.title} is publishing this Task's branch.`,
    );
  });

  it("holds a held Task's ways back while its worktree stays detached after, until it is given back", async () => {
    const paused = await aTaskIn(randomUUID(), "paused", "Onboard billing");
    const parked = await aTaskIn(randomUUID(), "parked", "Onboard admin");
    const worktrees = work.app.get(ProjectWorktreesForTests);
    const stays =
      "The Task's worktree stays detached at abc123: checking out its branch would overwrite its uncommitted edits.";
    worktrees.detached.set(paused.id, stays);
    worktrees.detached.set(parked.id, stays);

    expect(await work.app.get(TaskService).restartProblems(paused.id)).toEqual([stays]);
    await expect(work.app.get(TaskService).resume(paused.id, ANN_LEE)).rejects.toThrow(stays);
    expect(await work.app.get(HeldBranches).of(parked)).toEqual({ detachedWorktree: stays });

    worktrees.detached.delete(paused.id);
    worktrees.detached.delete(parked.id);
    expect(await work.app.get(TaskService).restartProblems(paused.id)).toEqual([]);
    expect(await work.app.get(HeldBranches).of(parked)).toEqual({});
  });

  it("refuses when the Pipeline setting can't be followed", async () => {
    const request = asked();
    work.app.get(KnownProjectsForTests).publishingPipelines.set(request.projectId, {
      pipelineId: NO_PUBLISH_STAGE,
      untickedStages: [],
    });

    await expect(publications().publish(request, ANN_LEE)).rejects.toThrow(
      new TaskRefused(["Checks only has no Publish Stage: nothing would be published."]),
    );
  });

  it("refuses Tests ticked with no test command, and lets it go with Tests unticked", async () => {
    const request = asked();
    work.app
      .get(KnownProjectsForTests)
      .commands.set(request.projectId, [
        { key: "lint", name: "Lint", commandLine: "npm run lint" },
      ]);

    await expect(publications().publish(request, ANN_LEE)).rejects.toThrow(
      `The Pipeline Publish a branch runs test, which The ${request.projectId} has no command for.`,
    );
    const { task } = await publications().publish(
      { ...request, stagesToRun: ["review-the-diff"] },
      ANN_LEE,
    );
    expect(task.publishBranch?.skippedStageKeys).toEqual(["tests"]);
  });
});

describe("GET /api/projects/:projectId/publish-a-branch", () => {
  it("answers the branches with Work's refusals, the Pipeline with its ticks and the pair's figures", async () => {
    const request = asked({ sourceBranch: "main", targetBranch: "feature/export" });
    work.app.get(KnownProjectsForTests).publishingPipelines.set(request.projectId, {
      pipelineId: null,
      untickedStages: ["tests", "publish"],
    });
    await publications().publish({ ...request, commits: "keep" }, ANN_LEE);

    const none = await sendJson(work, "GET", `/projects/${request.projectId}/publish-a-branch`);
    const pair = await sendJson(
      work,
      "GET",
      `/projects/${request.projectId}/publish-a-branch?source=main&target=feature%2Fexport&action=open-pull-request`,
    );

    expect(none.status).toBe(200);
    const offered = publishBranchChoicesSchema.parse(await none.json());
    expect(offered).toMatchObject({
      baseBranch: "main",
      branches: [
        {
          name: "main",
          kind: "both",
          refusal: "Merge `main` into `feature/export` is already publishing main.",
        },
        { name: "feature/export", kind: "local", refusal: null },
      ],
      fetchProblem: null,
      pipeline: {
        id: PUBLISH_A_BRANCH_PIPELINE,
        name: "Publish a branch",
        stages: [
          { key: "tests", ticked: false, alwaysRuns: false },
          { key: "review-the-diff", ticked: true, alwaysRuns: false },
          { key: "publish", ticked: true, alwaysRuns: true },
        ],
      },
      canOpenPullRequest: { ok: true },
      sourceRefusal: null,
      suggestedCommitMessage: null,
      commitCount: null,
    });
    expect(publishBranchChoicesSchema.parse(await pair.json())).toMatchObject({
      sourceRefusal: "Merge `main` into `feature/export` is already publishing main.",
      targetRefusal: null,
      suggestedCommitMessage: "Publish main",
      commitCount: 2,
      targetMovedSinceFork: false,
    });
  });
});

describe("publish_branch", () => {
  it("answers the Task through the route, and 422 with every reason when refused", async () => {
    const request = asked();

    const made = await sendJson(
      work,
      "POST",
      `/projects/${request.projectId}/publish-a-branch`,
      request,
    );
    const refused = await sendJson(
      work,
      "POST",
      `/projects/${request.projectId}/publish-a-branch`,
      request,
    );

    expect(made.status).toBe(200);
    expect(publishBranchAnswerSchema.parse(await made.json())).toMatchObject({
      task: { madeFor: "publish-branch", publishBranch: { sourceBranch: "feature/export" } },
      queued: null,
      startRefusal: null,
    });
    expect(refused.status).toBe(422);
    expect(workRefusalSchema.parse(await refused.json()).reasons).toEqual([
      "Merge `feature/export` into `main` is already publishing feature/export.",
    ]);
  });

  it("refuses an Agent's call before it is held, and lists what it does on the approval card", async () => {
    const [tool] = work.app
      .get(OfficeToolRegistry)
      .named([PUBLISH_BRANCH_ACTION.name], RUN_EVERY_CALL);
    if (!tool?.authority) throw new Error("No publish_branch tool.");
    const request = asked({ stagesToRun: [] });
    const call = anOfficeToolCall("a-session");

    expect(tool.authority.group).toBe("publishBranch");
    expect(await tool.authority.check?.(request, call)).toBeUndefined();
    expect(await tool.authority.approvalLines?.(request, call)).toEqual([
      "Source branch: feature/export",
      "Target branch: main",
      "Action: Merge",
      "Commits: Squash into one commit",
      "Commit message: Export usage as CSV",
      "Stages left unticked: Tests, Review the diff",
    ]);
    work.app
      .get(ProjectBranchPublicationsForTests)
      .refusals.set("feature/export", ["feature/export holds no commit main lacks."]);
    expect(await tool.authority.check?.(request, call)).toBe(
      "feature/export holds no commit main lacks.",
    );
    expect(starting.starts).toEqual([]);
  });
});
