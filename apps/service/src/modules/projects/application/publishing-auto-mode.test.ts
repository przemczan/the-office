import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { serviceVariables } from "../adapters/git/command-line-git.fixtures.js";
import {
  PUBLISHING_TEST,
  PublishingTestbed,
  commitMessage,
} from "../adapters/git/publishing-testbed.fixtures.js";
import { commitOnOrigin, gitIn } from "../adapters/git/temporary-repository.fixtures.js";
import type { PublishTarget } from "../domain/publication.js";

// Publish in Auto mode (spec 2.3.4, "Publish in Auto mode"): the Task lands by merge in a Project
// that publishes by pull request, and nothing else changes.
let testbed: PublishingTestbed;

beforeAll(async () => {
  testbed = await PublishingTestbed.create();
});

beforeEach(() => {
  testbed.pullRequests.reset();
  testbed.records.kept.clear();
});

afterAll(async () => {
  await testbed.remove();
});

const project = () => testbed.pullRequestProject();

function publishInAutoMode(taskId: string, target: PublishTarget = "publishing-mode") {
  return testbed.publishing.publish(project(), taskId, commitMessage, target, "merge");
}

/** Whether `ancestor` is part of `descendant`'s history, so the branch only moved forward. */
function movedForward(ancestor: string, descendant: string): boolean {
  try {
    gitIn(testbed.repository.path, "merge-base", "--is-ancestor", ancestor, descendant);
    return true;
  } catch {
    return false;
  }
}

describe(
  "Publishing in Auto mode in a Project that publishes by pull request",
  PUBLISHING_TEST,
  () => {
    it("merges an ordinary Task into the base as one commit, opening no pull request", async () => {
      const before = testbed.originCommitOf("main") ?? "";
      const task = await testbed.aTaskWithACommit(project());

      const publication = await publishInAutoMode(task.taskId);

      const landed = testbed.originCommitOf("main") ?? "";
      expect(publication).toEqual({
        kind: "merged",
        branch: task.branch,
        into: { remote: "origin", branch: "main" },
        commit: landed,
        subject: commitMessage.subject,
        head: task.commit,
        baseTakenIn: "not-needed",
        inAutoMode: { overrodePullRequest: true },
      });
      expect(gitIn(testbed.repository.path, "log", "--format=%B", "--max-count=1", landed)).toBe(
        commitMessage.whole,
      );
      expect(movedForward(before, landed)).toBe(true);
      expect(testbed.pullRequests.requests).toEqual([]);
      expect(await testbed.records.listOpen(project().id)).toEqual([]);
    });

    it("merges a Task into the Target branch it chose", async () => {
      const branch = "release/auto-mode";
      gitIn(testbed.repository.path, "fetch", "--quiet", "origin");
      gitIn(testbed.repository.path, "branch", branch, "origin/main");
      gitIn(testbed.repository.path, "push", "--quiet", "origin", branch);
      testbed.taskBases.chosenBranches.set(`task-${testbed.taskCount + 1}`, branch);
      const task = await testbed.aTaskWithACommit(project());
      const mainBefore = testbed.originCommitOf("main");

      const publication = await publishInAutoMode(task.taskId);

      expect(publication).toMatchObject({
        kind: "merged",
        into: { remote: "origin", branch },
        inAutoMode: { overrodePullRequest: true },
      });
      expect(testbed.originCommitOf(branch)).toBe(
        publication.kind === "merged" ? publication.commit : undefined,
      );
      expect(testbed.originCommitOf("main")).toBe(mainBefore);
      expect(testbed.pullRequests.requests).toEqual([]);
    });

    it("merges a Publishing Task's Initiative branch into the base", async () => {
      const branch = testbed.anInitiativeBranch("auto-mode-publishing");
      const taskId = "publishing-in-auto-mode";
      testbed.taskBases.publishingTasks.set(taskId, branch);
      const worktree = await testbed.worktrees.open(project(), taskId);
      await writeFile(join(worktree.path, "initiative.txt"), "from the Initiative\n");
      await testbed.git.commit(worktree.path, "Add initiative.txt", serviceVariables);

      const publication = await publishInAutoMode(taskId);

      expect(publication).toMatchObject({
        kind: "merged",
        into: { remote: "origin", branch: "main" },
        inAutoMode: { overrodePullRequest: true },
      });
      expect(testbed.pullRequests.requests).toEqual([]);
    });

    it("still only pushes the branch for a proof of concept", async () => {
      const task = await testbed.aTaskWithACommit(project());
      const mainBefore = testbed.originCommitOf("main");

      const publication = await publishInAutoMode(task.taskId, "branch-only");

      expect(publication).toEqual({ kind: "branch-pushed", branch: task.branch, remote: "origin" });
      expect(testbed.originCommitOf("main")).toBe(mainBefore);
      expect(testbed.originCommitOf(task.branch)).toBe(task.commit);
      expect(testbed.pullRequests.requests).toEqual([]);
    });

    it("publishes a Publish a branch Task as before", async () => {
      const held = await testbed.aTaskWithACommit(project());
      const publisher = `publisher-${held.taskId}`;
      testbed.taskBases.branchPublications.set(publisher, {
        source: held.branch,
        target: "main",
        action: "open-pull-request",
      });
      await testbed.worktrees.open(project(), publisher);
      gitIn(testbed.repository.path, "push", "--quiet", "origin", held.branch);

      const publication = await publishInAutoMode(publisher);

      expect(publication.kind).toBe("pull-request-opened");
    });

    it("keeps publishing by the pull request a Task already has open", async () => {
      const task = await testbed.aTaskWithACommit(project());
      await testbed.publishing.publish(project(), task.taskId, commitMessage, "publishing-mode");
      const mainBefore = testbed.originCommitOf("main");

      const publication = await publishInAutoMode(task.taskId);

      expect(publication).toMatchObject({ kind: "pull-request-opened", keptInAutoMode: true });
      expect(testbed.originCommitOf("main")).toBe(mainBefore);
    });

    it("ends with a conflict, leaving both branches as they were, never forcing", async () => {
      const file = `auto-conflict-${testbed.taskCount + 1}.txt`;
      const task = await testbed.aTaskWithACommit(project(), file);
      await commitOnOrigin(testbed.repository, "main", file);
      const mainBefore = testbed.originCommitOf("main");
      const branchBefore = testbed.localCommitOf(task.branch);

      const publication = await publishInAutoMode(task.taskId);

      expect(publication).toMatchObject({ kind: "base-moved", conflictedFiles: [file] });
      expect(testbed.originCommitOf("main")).toBe(mainBefore);
      expect(testbed.localCommitOf(task.branch)).toBe(branchBefore);
    });

    it("only moves the base forward, so nothing the base held is lost", async () => {
      const before = testbed.originCommitOf("main") ?? "";
      const task = await testbed.aTaskWithACommit(project());
      await commitOnOrigin(testbed.repository, "main", `other-${task.taskId}.txt`);
      const moved = testbed.originCommitOf("main") ?? "";

      await publishInAutoMode(task.taskId);

      const landed = testbed.originCommitOf("main") ?? "";
      expect(movedForward(before, moved)).toBe(true);
      expect(movedForward(moved, landed)).toBe(true);
    });
  },
);

describe("Publishing in a Project that merges, in Auto mode", PUBLISHING_TEST, () => {
  it("says it merged by Auto mode without overriding a pull request", async () => {
    const task = await testbed.aTaskWithACommit(testbed.mergingProject());

    const publication = await testbed.publishing.publish(
      testbed.mergingProject(),
      task.taskId,
      commitMessage,
      "publishing-mode",
      "merge",
    );

    expect(publication).toMatchObject({
      kind: "merged",
      inAutoMode: { overrodePullRequest: false },
    });
  });
});
