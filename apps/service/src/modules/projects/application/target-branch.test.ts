import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { officeIdentityForTests } from "../../office-identity/index.fixtures.js";
import {
  PUBLISHING_TEST,
  PublishingTestbed,
  commitMessage,
} from "../adapters/git/publishing-testbed.fixtures.js";
import { commitOnOrigin, gitIn } from "../adapters/git/temporary-repository.fixtures.js";
import { ShellCommandRunner } from "../adapters/shell/shell-command-runner.js";
import { ProjectNotFound } from "../domain/project-not-found.js";
import type { Project } from "../domain/project.js";
import { BranchDeletions } from "./branch-deletions.js";
import { BranchUpdates, UncommittedChangesInWorktree } from "./branch-updates.js";
import { CodeHosts } from "./code-hosts.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import { ProjectRemotes } from "./project-remotes.js";
import type { ProjectService } from "./project-service.js";
import { PullRequestRecords } from "./pull-request-records.js";
import { Resolving } from "./resolving.js";

// A Task's Target branch (spec §5.5, "A worktree per Task") on real git: an existing branch the
// Task starts from and publishes into, in place of the base branch.
let testbed: PublishingTestbed;
let project: Project;
let updates: BranchUpdates;
let resolving: Resolving;
let deletions: BranchDeletions;
let branches = 0;

beforeAll(async () => {
  testbed = await PublishingTestbed.create();
  project = { ...testbed.mergingProject(), deleteMergedBranches: true };
  const commands = new ProjectCommandRunner(new ShellCommandRunner());
  updates = new BranchUpdates(testbed.git, commands, testbed.worktrees);
  resolving = new Resolving(testbed.git, commands, testbed.worktrees, testbed.taskBases);
  const projects = {
    read: (id: string) =>
      id === project.id ? Promise.resolve(project) : Promise.reject(new ProjectNotFound(id)),
    list: () => Promise.resolve([project]),
  } as unknown as ProjectService;
  deletions = new BranchDeletions(
    projects,
    testbed.git,
    testbed.worktrees,
    commands,
    new ProjectRemotes(testbed.git, officeIdentityForTests()),
    testbed.taskBases,
    new PullRequestRecords(testbed.records),
    new CodeHosts([testbed.pullRequests]),
  );
});

beforeEach(() => {
  testbed.pullRequests.reset();
});

afterAll(async () => {
  await testbed.remove();
});

/** A branch of the Project at the origin's main, pushed to the origin when `pushed`. */
function aTargetBranch({ pushed = true } = {}): string {
  branches += 1;
  const branch = `release/target-${branches}`;
  const path = testbed.repository.path;
  gitIn(path, "fetch", "--quiet", "origin");
  gitIn(path, "branch", branch, "origin/main");
  if (pushed) gitIn(path, "push", "--quiet", "origin", branch);
  return branch;
}

/** A Task that picked `branch` as its Target branch, with one commit adding `file`. */
function aTaskOn(branch: string, file?: string) {
  testbed.taskBases.chosenBranches.set(`task-${testbed.taskCount + 1}`, branch);
  return testbed.aTaskWithACommit(project, file);
}

function publish(into: Project, taskId: string) {
  return testbed.publishing.publish(into, taskId, commitMessage, "publishing-mode");
}

describe("TaskBases.of with a Target branch", PUBLISHING_TEST, () => {
  it("takes the Project's base branch picked as the Target branch for the default base", async () => {
    testbed.taskBases.chosenBranches.set("picks-main", project.baseBranch);

    await expect(testbed.taskBases.of(project, "picks-main")).resolves.toEqual({
      kind: "base-branch",
    });
  });

  it("keeps any other branch as an existing branch the user chose", async () => {
    testbed.taskBases.chosenBranches.set("picks-release", "release/x");

    await expect(testbed.taskBases.of(project, "picks-release")).resolves.toEqual({
      kind: "existing-branch",
      origin: "chosen",
      branch: "release/x",
    });
  });
});

describe("Publishing into a Target branch", PUBLISHING_TEST, () => {
  it("lands the Task on the Target branch as one commit with its message, leaving the base alone", async () => {
    const branch = aTargetBranch();
    const before = testbed.localCommitOf(branch);
    const task = await aTaskOn(branch);
    const originMain = testbed.originCommitOf("main");

    const publication = await publish(project, task.taskId);

    const landed = testbed.localCommitOf(branch) ?? "";
    expect(publication).toMatchObject({
      kind: "merged",
      branch: task.branch,
      into: { remote: "origin", branch },
      commit: landed,
      head: task.commit,
    });
    expect(landed).not.toBe(before);
    expect(gitIn(testbed.repository.path, "log", "--format=%B", "--max-count=1", landed)).toBe(
      commitMessage.whole,
    );
    expect(gitIn(testbed.repository.path, "rev-parse", `${landed}^{tree}`)).toBe(
      gitIn(testbed.repository.path, "rev-parse", `${task.commit}^{tree}`),
    );
    expect(testbed.originCommitOf(branch)).toBe(landed);
    expect(testbed.originCommitOf("main")).toBe(originMain);
  });

  it("lands the Task on a Target branch that was only on the remote at Start, and pushes it", async () => {
    const branch = aTargetBranch();
    const remoteTip = testbed.originCommitOf(branch);
    gitIn(testbed.repository.path, "branch", "--quiet", "-D", branch);
    expect(testbed.localCommitOf(branch)).toBeUndefined();

    const task = await aTaskOn(branch);

    expect(testbed.localCommitOf(branch)).toBe(remoteTip);
    expect(gitIn(testbed.repository.path, "rev-parse", `${task.commit}^`)).toBe(remoteTip);
    const publication = await publish(project, task.taskId);
    const landed = testbed.localCommitOf(branch) ?? "";
    expect(publication).toMatchObject({ kind: "merged", into: { remote: "origin", branch } });
    expect(landed).not.toBe(remoteTip);
    expect(testbed.originCommitOf(branch)).toBe(landed);
  });

  it("makes a Target branch only on the remote once when two Tasks need it at the same time", async () => {
    const branch = aTargetBranch();
    const remoteTip = testbed.originCommitOf(branch);
    gitIn(testbed.repository.path, "branch", "--quiet", "-D", branch);
    const fresh = () => testbed.taskBases.freshExistingBranch(project, branch, {}, "chosen");

    const both = await Promise.all([fresh(), fresh()]);

    for (const made of both) expect(made).toMatchObject({ commit: remoteTip, local: remoteTip });
    expect(testbed.localCommitOf(branch)).toBe(remoteTip);
  });

  it("is refused, saying it is gone from the Project and its remote, for a Target branch on neither", async () => {
    testbed.taskBases.chosenBranches.set("picks-nothing", "release/nowhere");

    await expect(testbed.worktrees.open(project, "picks-nothing")).rejects.toThrow(
      `The Target branch release/nowhere is gone from ${project.name} and from its remote.`,
    );
  });

  it("refuses to move a Target branch checked out in the Project's checkout", async () => {
    const branch = aTargetBranch();
    const task = await aTaskOn(branch);
    gitIn(testbed.repository.path, "checkout", "--quiet", branch);
    const before = testbed.localCommitOf(branch);

    try {
      const publication = await publish(project, task.taskId);

      expect(publication).toMatchObject({ kind: "failed" });
      expect(publication.kind === "failed" && publication.error).toContain(
        `The Target branch ${branch} is checked out in ${testbed.repository.path}`,
      );
      expect(testbed.localCommitOf(branch)).toBe(before);
      expect(testbed.originCommitOf(branch)).toBe(before);
    } finally {
      gitIn(testbed.repository.path, "checkout", "--quiet", "main");
    }
  });

  it("refuses to move a Target branch checked out in another worktree", async () => {
    const branch = aTargetBranch();
    const task = await aTaskOn(branch);
    const elsewhere = join(testbed.repository.folder, `users-checkout-${branches}`);
    gitIn(testbed.repository.path, "worktree", "add", "--quiet", elsewhere, branch);
    const before = testbed.localCommitOf(branch);

    const publication = await publish(project, task.taskId);

    expect(publication.kind === "failed" && publication.error).toContain(
      `The Target branch ${branch} is checked out in ${elsewhere}`,
    );
    expect(testbed.localCommitOf(branch)).toBe(before);
    gitIn(testbed.repository.path, "worktree", "remove", "--force", elsewhere);
  });

  it("refuses a pull request into a Target branch the remote doesn't have, pushing nothing", async () => {
    const branch = aTargetBranch({ pushed: false });
    const pullRequests = testbed.pullRequestProject();
    const task = await aTaskOn(branch);

    const publication = await publish(pullRequests, task.taskId);

    expect(publication).toEqual({
      kind: "failed",
      error: `The Target branch ${branch} isn't on origin, so a pull request can't be opened into it. Push it there first, then run Publish again.`,
    });
    expect(testbed.originCommitOf(task.branch)).toBeUndefined();
    expect(testbed.originCommitOf(branch)).toBeUndefined();
    expect(testbed.pullRequests.requests).toEqual([]);
  });
});

describe("Resolving a Task with a Target branch", PUBLISHING_TEST, () => {
  it("names the Target branch as the base whose merge conflicts", async () => {
    const branch = aTargetBranch();
    const file = "both-in-target.txt";
    const task = await aTaskOn(branch, file);
    await commitOnOrigin(testbed.repository, branch, file);

    const start = await resolving.start(project, task.taskId);

    expect(start).toMatchObject({
      kind: "conflicted",
      base: { remote: "origin", branch },
      conflictedFiles: [file],
    });
    await resolving.abandon(project, task.taskId);
  });
});

describe("Deleting the branch of a Task with a Target branch", PUBLISHING_TEST, () => {
  it("judges it merged into the Target branch and leaves the Target branch itself", async () => {
    const target = aTargetBranch();
    const task = await aTaskOn(target);
    gitIn(testbed.repository.path, "push", "--quiet", "origin", task.branch);
    await publish(project, task.taskId);
    const owner = { kind: "task", taskId: task.taskId, targetBranch: target } as const;

    const preview = await deletions.judge(project.id, task.branch, owner);

    expect(preview.baseBranch).toBe(target);
    expect(preview.holdsWork).toBeNull();
    expect(preview.refusal).toBeNull();
    const deletion = await deletions.delete(project.id, task.branch, owner, {
      expected: preview.copies.map(({ kind, commit }) => ({ kind, commit })),
      deleteUnmerged: false,
    });
    expect(deletion.kind).toBe("deleted");
    expect(testbed.localCommitOf(task.branch)).toBeUndefined();
    expect(testbed.originCommitOf(task.branch)).toBeUndefined();
    expect(testbed.localCommitOf(target)).toBeDefined();
    expect(testbed.originCommitOf(target)).toBeDefined();
  });

  it("judges a Task's branch not yet landed as holding its commits against the Target branch", async () => {
    const target = aTargetBranch();
    const task = await aTaskOn(target);

    const preview = await deletions.judge(project.id, task.branch, {
      kind: "task",
      taskId: task.taskId,
      targetBranch: target,
    });

    expect(preview.baseBranch).toBe(target);
    expect(preview.holdsWork).toMatchObject({ commitCount: 1 });
  });
});

describe("Rebuilding a Task's branch on its new Target branch", PUBLISHING_TEST, () => {
  it("resets the branch onto the fetched Target branch, keeping its old head", async () => {
    const target = aTargetBranch();
    const task = await testbed.aTaskWithACommit(project);
    testbed.taskBases.chosenBranches.set(task.taskId, target);
    const targetTip = await commitOnOrigin(testbed.repository, target, "target-only.txt");
    const keptRef = `refs/office/started-over/${task.taskId}/1`;

    await expect(updates.resetToBase(project, task.taskId, keptRef)).resolves.toEqual({
      resetTo: target,
      commit: targetTip,
    });

    expect(gitIn(testbed.repository.path, "rev-parse", keptRef)).toBe(task.commit);
    expect(testbed.localCommitOf(task.branch)).toBe(targetTip);
  });

  it("rebuilds onto a new Target branch only on the remote, making it locally", async () => {
    const target = aTargetBranch();
    const targetTip = await commitOnOrigin(testbed.repository, target, "remote-only.txt");
    gitIn(testbed.repository.path, "branch", "--quiet", "-D", target);
    const task = await testbed.aTaskWithACommit(project);
    testbed.taskBases.chosenBranches.set(task.taskId, target);
    const keptRef = `refs/office/started-over/${task.taskId}/1`;

    await expect(
      updates.resetToBase(project, task.taskId, keptRef, { refuseUncommittedChanges: true }),
    ).resolves.toEqual({ resetTo: target, commit: targetTip });

    expect(testbed.localCommitOf(target)).toBe(targetTip);
    expect(testbed.localCommitOf(task.branch)).toBe(targetTip);
  });

  it("is refused while the worktree has changes not committed, when asked to refuse them", async () => {
    const target = aTargetBranch();
    const task = await testbed.aTaskWithACommit(project);
    testbed.taskBases.chosenBranches.set(task.taskId, target);
    const worktree = testbed.worktrees.pathOf(project, task.taskId);
    await writeFile(join(worktree, "draft.txt"), "not committed\n");
    const keptRef = `refs/office/started-over/${task.taskId}/1`;

    await expect(
      updates.resetToBase(project, task.taskId, keptRef, { refuseUncommittedChanges: true }),
    ).rejects.toBeInstanceOf(UncommittedChangesInWorktree);

    expect(testbed.localCommitOf(task.branch)).toBe(task.commit);
  });
});
