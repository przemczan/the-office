import { describe, expect, it } from "vitest";
import type { EventBus } from "../../../platform/events/event-bus.js";
import type { Initiative } from "../domain/initiative.js";
import { TaskRefused } from "../domain/task-refused.js";
import type { Task } from "../domain/task.js";
import { anInitiative, aTask } from "../domain/work.fixtures.js";
import type { InitiativeRepository } from "../ports/initiative-repository.js";
import type { ProjectWorktrees } from "../ports/project-worktrees.js";
import type { TaskRepository } from "../ports/task-repository.js";
import { TargetBranches } from "./target-branches.js";

const madeAt = new Date("2026-11-12T08:00:00.000Z");
const initiative: Initiative = anInitiative({
  id: "sync",
  state: "active",
  shortName: "usage-exports",
  pipelines: [{ projectId: "firmware", pipelineId: "full" }],
  branches: [{ projectId: "firmware", madeAt }],
});
const choices = {
  baseBranch: "main",
  fetchProblem: undefined,
  branches: [
    { name: "main", localOnly: false },
    { name: "release/2", localOnly: false },
    { name: "initiative/usage-exports", localOnly: false },
    { name: "initiative/other-0000", localOnly: false },
  ],
};

function targetBranchesFor(
  task: Task,
  {
    rebuildRefusal,
    pushed = [],
  }: {
    readonly rebuildRefusal?: string;
    /** Branches so far only on the remote, known once it is fetched. */
    readonly pushed?: readonly string[];
  } = {},
) {
  const saved: (string | undefined)[] = [];
  const fetches: boolean[] = [];
  let current = task;
  const tasks = { find: async () => current } as unknown as TaskRepository;
  const initiatives = {
    find: async () => initiative,
    changeMembership: async (
      _id: string,
      _taskId: string,
      change: (i: Initiative, held: Task, all: Task[]) => Promise<{ task: { task: Task } }>,
    ) => {
      const changed = await change(initiative, current, [current]);
      if (changed) current = changed.task.task;
      saved.push(changed?.task.task.targetBranch);
      return changed;
    },
  } as unknown as InitiativeRepository;
  const worktrees = {
    branchChoices: async (_projectId: string, { fetch }: { readonly fetch: boolean }) => {
      fetches.push(fetch);
      if (!fetch) return choices;
      const fetched = pushed.map((name) => ({ name, localOnly: false }));
      return { ...choices, branches: [...choices.branches, ...fetched] };
    },
    exists: async () => rebuildRefusal !== undefined,
    rebuildOnTargetBranch: async () => ({ kind: "refused", reason: rebuildRefusal }),
  } as unknown as ProjectWorktrees;
  const events = { publish: async () => undefined } as unknown as EventBus;
  return { service: new TargetBranches(tasks, initiatives, worktrees, events), saved, fetches };
}

describe("TargetBranches", () => {
  it("refuses a Task made in an Initiative with a branch in its Project, which the Initiative decides", async () => {
    const locked = aTask({ id: "t", projectId: "firmware", initiativeId: "sync" });
    const { service } = targetBranchesFor(locked);

    expect((await service.choices("t", { fetch: false })).lockedByInitiative).toBe(true);
    await expect(service.choose("t", "release/2")).rejects.toBeInstanceOf(TaskRefused);
  });

  it("lets a Task of an Initiative pick the Initiative's own branch, not another Initiative's", async () => {
    const onRelease = aTask({
      id: "t",
      projectId: "firmware",
      initiativeId: "sync",
      targetBranch: "release/2",
    });
    const { service, saved } = targetBranchesFor(onRelease);

    const names = (await service.choices("t", { fetch: false })).branches.map(({ name }) => name);
    expect(names).toEqual(["main", "release/2", "initiative/usage-exports"]);

    await expect(service.choose("t", "initiative/other-0000")).rejects.toBeInstanceOf(TaskRefused);
    await service.choose("t", "initiative/usage-exports");
    expect(saved).toEqual([undefined]);
  });

  it("takes a branch known here without fetching the remote", async () => {
    const { service, saved, fetches } = targetBranchesFor(
      aTask({ id: "t", projectId: "firmware", initiativeId: "sync", targetBranch: "main" }),
    );

    await service.choose("t", "release/2");

    expect(saved).toEqual(["release/2"]);
    expect(fetches).toEqual([false]);
  });

  it("fetches the remote for a branch not known here, and takes one just pushed", async () => {
    const { service, saved, fetches } = targetBranchesFor(
      aTask({ id: "t", projectId: "firmware", initiativeId: "sync", targetBranch: "release/2" }),
      { pushed: ["just-pushed"] },
    );

    await service.choose("t", "just-pushed");

    expect(saved).toEqual(["just-pushed"]);
    expect(fetches).toEqual([false, true]);
    await expect(service.choose("t", "nowhere")).rejects.toBeInstanceOf(TaskRefused);
  });

  it("puts the Target branch back when its worktree's branch can't be rebuilt, even onto the Initiative's", async () => {
    const onRelease = aTask({
      id: "t",
      projectId: "firmware",
      initiativeId: "sync",
      targetBranch: "release/2",
    });
    const { service, saved } = targetBranchesFor(onRelease, { rebuildRefusal: "Not committed." });

    await expect(service.choose("t", "initiative/usage-exports")).rejects.toEqual(
      new TaskRefused(["Not committed."]),
    );
    expect(saved).toEqual([undefined, "release/2"]);
  });
});
