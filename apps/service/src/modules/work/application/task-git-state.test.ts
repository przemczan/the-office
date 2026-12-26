import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ownProjectsQueue } from "../adapters/postgres/postgres-queue-repository.fixtures.js";
import type { QueuedTask } from "../domain/queue.js";
import type { Task, TaskState } from "../domain/task.js";
import { TaskRefused } from "../domain/task-refused.js";
import { ANN_LEE, aTask } from "../domain/work.fixtures.js";
import {
  ProjectGitStateOperationsForTests,
  TaskStageRunsNowForTests,
  ThreadTurnsForTests,
  WorkSettingsForTests,
} from "../ports/work-ports.fixtures.js";
import { ProjectGitStateOperations } from "../ports/project-git-state-operations.js";
import type { QueueRepository } from "../ports/queue-repository.js";
import type { TaskRepository } from "../ports/task-repository.js";
import { WorkSettings } from "../ports/work-settings.js";
import { tasksHttp } from "../tasks.controller.fixtures.js";
import {
  sendJson,
  startWorkApplication,
  WORKTREE_RELEASE_FOR_TESTS,
  type WorkApplication,
} from "../work-application.fixtures.js";
import { PlanningService } from "./planning-service.js";
import { StartService } from "./start-service.js";
import {
  gitStateAuthorOf,
  KEPT_ON_PURPOSE,
  QUEUED_REFUSAL,
  TaskGitState,
  TURN_RUNNING_REFUSAL,
} from "./task-git-state.js";
import { TaskLocks } from "./task-locks.js";
import { TaskService } from "./task-service.js";
import {
  TaskWorktreeReleases,
  WorktreeReleaseRefused,
  type WorktreeReleaseWork,
} from "./task-worktree-releases.js";

const AUTHOR = gitStateAuthorOf(
  { kind: "person", roleKey: "caretaker", askedBy: { userId: "user-ann", name: "Ann Lee" } },
  { threadId: "thread-7" },
);
const RELEASE = { expectedHead: "abc123", why: "Publish a branch needs office/x free." };
const DISCARD = { expectedHead: "abc123", paths: ["notes.txt"], why: "Left over by a test." };

/** TaskGitState on fakes: one Task as a test puts it, the queue as it says. */
function service(task: Task, queued: readonly string[] = []) {
  const tasks = { find: async (id: string) => (id === task.id ? task : undefined) };
  const queue = {
    list: async () => queued.map((taskId) => ({ taskId }) as unknown as QueuedTask),
  };
  const stageRuns = new TaskStageRunsNowForTests();
  const turns = new ThreadTurnsForTests();
  const git = new ProjectGitStateOperationsForTests();
  const releases = new TaskWorktreeReleases();
  const released: string[] = [];
  releases.register({
    release: async (taskId, request) => {
      released.push(taskId);
      return WORKTREE_RELEASE_FOR_TESTS.release(taskId, request);
    },
  });
  const gitState = new TaskGitState(
    tasks as unknown as TaskRepository,
    queue as unknown as QueueRepository,
    stageRuns,
    turns,
    git,
    releases,
    new TaskLocks(),
  );
  return { gitState, stageRuns, turns, git, releases, released };
}

function settled(promise: Promise<unknown>): () => boolean {
  let done = false;
  void promise.then(
    () => (done = true),
    () => (done = true),
  );
  return () => done;
}

async function refusalOf(promise: Promise<unknown>): Promise<readonly string[]> {
  const error = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(TaskRefused);
  return (error as TaskRefused).reasons;
}

describe("TaskGitState: the Task's rules", () => {
  it.each<TaskState>(["backlog", "ready", "done", "dropped"])(
    "releases a %s Task's worktree, recorded around the whole step",
    async (state) => {
      const { gitState, git, released } = service(aTask({ state }));

      const change = await gitState.release("task-1", RELEASE, AUTHOR);

      expect(released).toEqual(["task-1"]);
      expect(change).toMatchObject({ outcome: "done", operationId: "operation-1" });
      expect(git.records).toEqual([
        {
          id: "operation-1",
          start: {
            projectId: "admin-panel",
            taskId: "task-1",
            operation: "release-worktree",
            expectedHead: "abc123",
            why: RELEASE.why,
            author: {
              madeBy: { kind: "person", roleKey: "caretaker", threadId: "thread-7" },
              askedBy: "user-ann",
            },
          },
          end: { outcome: "done", after: { head: "abc123", branch: "office/task-1" } },
        },
      ]);
    },
  );

  it.each<[TaskState, string]>([
    ["paused", KEPT_ON_PURPOSE],
    ["parked", KEPT_ON_PURPOSE],
    ["in-progress", "Stop it first"],
    ["waiting-on-you", "answer it, or Stop it first"],
    ["planning", "Back to Backlog first"],
    ["shaping", "has no worktree yet"],
  ])("refuses a %s Task, writing no record and changing nothing", async (state, words) => {
    const { gitState, git, released } = service(aTask({ state }));

    const [release] = await refusalOf(gitState.release("task-1", RELEASE, AUTHOR));
    const [discard] = await refusalOf(gitState.discard("task-1", DISCARD, AUTHOR));

    expect(release).toContain(words);
    expect(discard).toBe(release);
    expect(await gitState.refusalsOfRelease("task-1", RELEASE)).toEqual([release]);
    expect(git.records).toEqual([]);
    expect(released).toEqual([]);
    expect(git.discarded).toEqual([]);
  });

  it("refuses a queued Task: take it out of the queue first", async () => {
    const { gitState, git } = service(aTask({ state: "ready" }), ["task-1"]);

    expect(await refusalOf(gitState.release("task-1", RELEASE, AUTHOR))).toEqual([QUEUED_REFUSAL]);
    expect(QUEUED_REFUSAL).toContain("Take it out of the queue first");
    expect(git.records).toEqual([]);
  });

  it("refuses while a Stage run of the Task hasn't ended", async () => {
    const { gitState, stageRuns, git } = service(aTask({ state: "done" }));
    stageRuns.unfinished.set("task-1", {
      id: "run-3",
      number: 3,
      stageName: "Review",
      threadId: undefined,
      engineId: undefined,
    });

    const [reason] = await refusalOf(gitState.discard("task-1", DISCARD, AUTHOR));

    expect(reason).toContain("Stage run 3 (Review) hasn't ended");
    expect(git.records).toEqual([]);
  });

  it("refuses while a turn runs in a Thread on the Task, the asking one among them", async () => {
    const { gitState, turns, git } = service(aTask({ state: "backlog" }));
    turns.runningOnTasks.add("task-1");

    expect(await refusalOf(gitState.release("task-1", RELEASE, AUTHOR))).toEqual([
      TURN_RUNNING_REFUSAL,
    ]);
    expect(TURN_RUNNING_REFUSAL).toContain("Ask from a chat, or once its turn ends");
    expect(git.records).toEqual([]);
  });

  it("refuses as Projects' read-only judgement says, writing no record", async () => {
    const { gitState, git, released } = service(aTask({ state: "ready" }));
    git.releaseRefusals.set("task-1", [
      "The worktree has uncommitted changes: discard them first.",
    ]);

    expect(await refusalOf(gitState.release("task-1", RELEASE, AUTHOR))).toEqual([
      "The worktree has uncommitted changes: discard them first.",
    ]);
    expect(await gitState.refusalsOfRelease("task-1", RELEASE)).toEqual([
      "The worktree has uncommitted changes: discard them first.",
    ]);
    expect(git.records).toEqual([]);
    expect(released).toEqual([]);
  });
});

describe("TaskGitState: the record when a part fails", () => {
  it("ends the record failed and answers failed when Pipelines' release throws", async () => {
    const { gitState, git, releases } = service(aTask({ state: "dropped" }));
    releases.register({
      release: async () => {
        throw new Error("The Initiative's branch couldn't be held.");
      },
    });

    const change = await gitState.release("task-1", RELEASE, AUTHOR);

    expect(change).toEqual({
      outcome: "failed",
      operationId: "operation-1",
      detail: "The Initiative's branch couldn't be held.",
    });
    expect(git.records[0]?.end).toEqual({
      outcome: "failed",
      detail: "The Initiative's branch couldn't be held.",
    });
  });

  it("refuses with Projects' late refusal, its record ended failed with the words", async () => {
    const { gitState, git, releases } = service(aTask({ state: "done" }));
    releases.register({
      release: async () => {
        throw new WorktreeReleaseRefused([
          "HEAD changed since it was read; read the git state again.",
        ]);
      },
    });

    expect(await refusalOf(gitState.release("task-1", RELEASE, AUTHOR))).toEqual([
      "HEAD changed since it was read; read the git state again.",
    ]);
    expect(git.records[0]?.end).toEqual({
      outcome: "failed",
      detail: "HEAD changed since it was read; read the git state again.",
    });
  });

  it("discards through Projects, recorded with the paths, and refuses its late refusal", async () => {
    const { gitState, git } = service(aTask({ state: "backlog" }));

    const done = await gitState.discard("task-1", DISCARD, AUTHOR);
    git.discardAnswers.set("task-1", { outcome: "refused", reasons: ["The paths changed."] });
    const reasons = await refusalOf(gitState.discard("task-1", DISCARD, AUTHOR));

    expect(done).toMatchObject({ outcome: "done", operationId: "operation-1" });
    expect(
      git.records.map(({ start, end }) => [start.operation, start.paths, end?.outcome]),
    ).toEqual([
      ["discard-task-changes", ["notes.txt"], "done"],
      ["discard-task-changes", ["notes.txt"], "failed"],
    ]);
    expect(reasons).toEqual(["The paths changed."]);
  });

  it("ends the record failed and passes on what isn't git's when the discard throws", async () => {
    const { gitState, git } = service(aTask({ state: "backlog" }));
    git.discardTaskChanges = async () => {
      throw new Error("The database went away.");
    };

    await expect(gitState.discard("task-1", DISCARD, AUTHOR)).rejects.toThrow(
      "The database went away.",
    );
    expect(git.records[0]?.end).toEqual({ outcome: "failed", detail: "The database went away." });
  });
});

describe("TaskGitState: a Start or Make a plan asked during a release", () => {
  let officeData: string;
  let work: WorkApplication;
  let projectId: string;
  const startedIds: string[] = [];
  const { create, readyFromBacklog, readTask } = tasksHttp(() => ({ work, projectId }));

  beforeAll(async () => {
    officeData = await mkdtemp(join(tmpdir(), "office-task-git-state-"));
  });

  afterAll(async () => {
    await rm(officeData, { recursive: true, force: true });
  });

  beforeEach(async () => {
    projectId = `project-${randomUUID()}`;
    const settings = new WorkSettingsForTests();
    await settings.changeOfficeWideLimit(1);
    work = await startWorkApplication(officeData, [
      { provide: WorkSettings, useValue: settings },
      ownProjectsQueue(() => [projectId]),
      tasksHttp(() => ({ work, projectId })).ownProjectTasks(),
    ]);
  });

  afterEach(async () => {
    for (const id of startedIds.splice(0)) await sendJson(work, "POST", `/tasks/${id}/drop`);
    await work.app.close();
  });

  /**
   * A release held until `letGo` is called, which first runs `meanwhile` holding the Task's lock;
   * `inside` resolves once it holds it.
   */
  function heldRelease(meanwhile: (taskId: string) => Promise<unknown> = async () => undefined) {
    let letGo!: () => void;
    const held = new Promise<void>((resolve) => (letGo = resolve));
    let entered!: () => void;
    const inside = new Promise<void>((resolve) => (entered = resolve));
    const release: WorktreeReleaseWork = {
      release: async (taskId, request) => {
        entered();
        await held;
        await meanwhile(taskId);
        return WORKTREE_RELEASE_FOR_TESTS.release(taskId, request);
      },
    };
    work.app.get(TaskWorktreeReleases).register(release);
    return { letGo, inside };
  }

  const gitState = () => work.app.get(TaskGitState);
  const userAuthor = gitStateAuthorOf(ANN_LEE);

  it("a Start waits for the release, and is judged on the Task's state after it: started", async () => {
    const task = await readyFromBacklog();
    startedIds.push(task.id);
    const { letGo, inside } = heldRelease();

    const releasing = gitState().release(task.id, RELEASE, userAuthor);
    await inside;
    const starting = work.app
      .get(StartService)
      .start(task.id, { onOverlap: "start-anyway" }, ANN_LEE);
    const startEnded = settled(starting);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(startEnded()).toBe(false);
    letGo();
    expect(await releasing).toMatchObject({ outcome: "done" });
    expect((await starting).kind).toBe("started");
    expect((await readTask(task.id)).state).toBe("in-progress");
  });

  it("a Start asked meanwhile is refused when the Task left Ready under the release", async () => {
    const task = await readyFromBacklog();
    const { letGo, inside } = heldRelease((taskId) =>
      work.app.get(TaskService).drop(taskId, ANN_LEE),
    );

    const releasing = gitState().release(task.id, RELEASE, userAuthor);
    await inside;
    const starting = work.app
      .get(StartService)
      .start(task.id, { onOverlap: "start-anyway" }, ANN_LEE);
    letGo();
    await releasing;

    await expect(starting).rejects.toBeInstanceOf(TaskRefused);
    expect((await readTask(task.id)).state).toBe("dropped");
  });

  it("a Make a plan waits for the release, then moves the Task to Planning", async () => {
    const task = await create();
    const { letGo, inside } = heldRelease();

    const releasing = gitState().release(task.id, RELEASE, userAuthor);
    await inside;
    const planning = work.app.get(PlanningService).makeAPlan(task.id, false, ANN_LEE);
    const planningEnded = settled(planning);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(planningEnded()).toBe(false);
    expect((await readTask(task.id)).state).toBe("backlog");
    letGo();
    await releasing;
    expect((await planning).state).toBe("planning");
    await sendJson(work, "POST", `/tasks/${task.id}/drop`);
  });

  it("is refused once a Start judged first has the Task In progress", async () => {
    const task = await readyFromBacklog();
    startedIds.push(task.id);
    await work.app.get(StartService).start(task.id, { onOverlap: "start-anyway" }, ANN_LEE);

    const [reason] = await refusalOf(gitState().release(task.id, RELEASE, userAuthor));

    expect(reason).toContain("In progress");
    expect(
      (work.app.get(ProjectGitStateOperations) as ProjectGitStateOperationsForTests).records,
    ).toEqual([]);
  });
});
