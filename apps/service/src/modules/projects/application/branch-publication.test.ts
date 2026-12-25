import { mkdir, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { PUBLISHING_TEST, PublishingTestbed } from "../adapters/git/publishing-testbed.fixtures.js";
import { serviceVariables } from "../adapters/git/command-line-git.fixtures.js";
import { commitOnOrigin, gitIn } from "../adapters/git/temporary-repository.fixtures.js";
import { ShellCommandRunner } from "../adapters/shell/shell-command-runner.js";
import { ProjectNotFound } from "../domain/project-not-found.js";
import type { Project } from "../domain/project.js";
import { aProject } from "../domain/project.fixtures.js";
import {
  BranchPublicationChecks,
  suggestedMessage,
  type BranchPublicationRequest,
} from "./branch-publication-checks.js";
import { CodeHosts } from "./code-hosts.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import type { ProjectService } from "./project-service.js";

// Publish a branch on real git (spec §5.5, "A Publish a branch Task's source branch"): the checks
// of a source and a target, and the worktree on the source, a held Task's worktree detached
// beside it and given its branch back once the Task ends.
let testbed: PublishingTestbed;
let project: Project;
/** A Project whose own checkout is a clone in The Office's repositories folder, once a test made it. */
let shop: Project | undefined;
let checks: BranchPublicationChecks;
let branches = 0;

beforeAll(async () => {
  testbed = await PublishingTestbed.create();
  project = testbed.mergingProject();
  const projects = {
    read: (id: string) => {
      const found = [project, shop].find((each) => each?.id === id);
      return found ? Promise.resolve(found) : Promise.reject(new ProjectNotFound(id));
    },
  } as unknown as ProjectService;
  checks = new BranchPublicationChecks(
    projects,
    testbed.git,
    new ProjectCommandRunner(new ShellCommandRunner()),
    new CodeHosts([testbed.pullRequests], OfficeTestInstance.OFF),
    testbed.worktrees,
    testbed.taskBases,
    testbed.targetCheckouts,
  );
});

beforeEach(() => {
  testbed.pullRequests.reset();
});

afterAll(async () => {
  await testbed.remove();
});

function aBranchName(): string {
  branches += 1;
  return `feature/branch-${branches}`;
}

/** A branch at the origin's main with one commit adding `file`, pushed to the origin when `pushed`. */
async function aBranchWithACommit({ pushed = true } = {}): Promise<string> {
  const branch = aBranchName();
  const file = `${branch.replace("/", "-")}.txt`;
  const path = testbed.repository.path;
  gitIn(path, "fetch", "--quiet", "origin");
  gitIn(path, "branch", branch, "origin/main");
  const worktree = join(testbed.repository.folder, `work-${branches}`);
  gitIn(path, "worktree", "add", "--quiet", worktree, branch);
  await writeFile(join(worktree, file), "from the branch\n");
  gitIn(worktree, "add", ".");
  gitIn(worktree, "commit", "--quiet", "--message", `Add ${file}`);
  gitIn(path, "worktree", "remove", "--force", worktree);
  if (pushed) gitIn(path, "push", "--quiet", "origin", branch);
  return branch;
}

function request(fields: Partial<BranchPublicationRequest>): BranchPublicationRequest {
  return {
    projectId: project.id,
    sourceBranch: "main",
    targetBranch: "main",
    action: "open-pull-request",
    commits: "squash",
    heldTaskId: undefined,
    ...fields,
  };
}

describe("BranchPublicationChecks.check", PUBLISHING_TEST, () => {
  it("lets a branch with a commit open a pull request into the base branch", async () => {
    const source = await aBranchWithACommit();

    await expect(checks.check(request({ sourceBranch: source }))).resolves.toEqual([]);
  });

  it("fetches the remote first, so it takes a branch that so far exists only there", async () => {
    const source = aBranchName();
    await commitOnOrigin(testbed.repository, source, "only-on-the-origin.txt");

    await expect(checks.check(request({ sourceBranch: source }))).resolves.toEqual([]);
  });

  it("refuses a source equal to the target", async () => {
    const source = await aBranchWithACommit();

    await expect(
      checks.check(request({ sourceBranch: source, targetBranch: source })),
    ).resolves.toContain("The source and the target are the same branch.");
  });

  it("refuses a source holding nothing the target lacks", async () => {
    const source = aBranchName();
    gitIn(testbed.repository.path, "branch", source, "origin/main");

    await expect(checks.check(request({ sourceBranch: source }))).resolves.toEqual([
      `Nothing to publish: main already has every commit of ${source}.`,
    ]);
  });

  it("refuses a source that diverged from the remote's copy", async () => {
    const source = await aBranchWithACommit();
    await commitOnOrigin(testbed.repository, source, "on-the-origin.txt");
    const path = testbed.repository.path;
    const worktree = join(testbed.repository.folder, `diverge-${branches}`);
    gitIn(path, "worktree", "add", "--quiet", worktree, source);
    await writeFile(join(worktree, "here.txt"), "here\n");
    gitIn(worktree, "add", ".");
    gitIn(worktree, "commit", "--quiet", "--message", "Add here.txt");
    gitIn(path, "worktree", "remove", "--force", worktree);

    await expect(checks.check(request({ sourceBranch: source }))).resolves.toEqual([
      `${source} has diverged from ${source} on origin: each has commits the other doesn't. Bring them together by hand, then try again.`,
    ]);
  });

  it("refuses a source checked out elsewhere, but not in the held Task's own worktree", async () => {
    const held = await testbed.aTaskWithACommit(project);
    const where = testbed.worktrees.pathOf(project, held.taskId);

    await expect(checks.check(request({ sourceBranch: held.branch }))).resolves.toEqual([
      `It is checked out in a Task's worktree (${where}). Once that Task is Done or Dropped, try again.`,
    ]);
    await expect(
      checks.check(request({ sourceBranch: held.branch, heldTaskId: held.taskId })),
    ).resolves.toEqual([]);
  });

  it("takes a Done Task's branch as the source, its worktree gone as the Task ended", async () => {
    const done = await testbed.aTaskWithACommit(project);
    await testbed.worktrees.remove(project, done.taskId);

    await expect(checks.check(request({ sourceBranch: done.branch }))).resolves.toEqual([]);
  });

  it("refuses a pull request into a target the remote doesn't have, and without a sign-in", async () => {
    const source = await aBranchWithACommit();
    const target = await aBranchWithACommit({ pushed: false });
    testbed.pullRequests.blocker = "Sign in with GitHub first.";

    await expect(
      checks.check(request({ sourceBranch: source, targetBranch: target })),
    ).resolves.toEqual(["Sign in with GitHub first.", `${target} isn't on the remote.`]);
  });

  it("refuses a merge into a target checked out in the user's own checkout, and takes one checked out nowhere", async () => {
    const source = await aBranchWithACommit();
    const target = await aBranchWithACommit({ pushed: false });

    await expect(checks.check(request({ sourceBranch: source, action: "merge" }))).resolves.toEqual(
      [
        `main is checked out in ${project.name}'s own checkout (${await realpath(testbed.repository.path)}), which is outside The Office's folders: a merge into it would change files under that checkout. Check out another branch there, then try again.`,
      ],
    );
    await expect(
      checks.check(request({ sourceBranch: source, targetBranch: target, action: "merge" })),
    ).resolves.toEqual([]);
  });

  it("refuses a merge into a target a Task's worktree has checked out", async () => {
    const source = await aBranchWithACommit();
    const task = await testbed.aTaskWithACommit(project);
    const where = await realpath(testbed.worktrees.pathOf(project, task.taskId));

    await expect(
      checks.check(request({ sourceBranch: source, targetBranch: task.branch, action: "merge" })),
    ).resolves.toContain(
      `${task.branch} is checked out in a Task's worktree (${where}): a merge into it would change files under that checkout. Once that Task is Done or Dropped, try again.`,
    );
  });

  it("takes a merge into a target The Office's clone has checked out while it is clean", async () => {
    const path = join(
      testbed.officeData.folder("repositories"),
      "git.example.test",
      "acme",
      "shop",
    );
    await mkdir(dirname(path), { recursive: true });
    gitIn(testbed.repository.folder, "clone", "--quiet", testbed.repository.originPath, path);
    const clone = await realpath(path);
    shop = aProject({ id: "shop", name: "Shop", path: clone, publishingMode: "merge" });
    const source = await aBranchWithACommit();
    const merge = request({ projectId: shop.id, sourceBranch: source, action: "merge" });

    await expect(checks.check(merge)).resolves.toEqual([]);
    await writeFile(join(clone, "notes.txt"), "mine\n");
    await expect(checks.check(merge)).resolves.toEqual([
      `main is checked out in Shop's own checkout (${clone}), which has changes nobody committed: a merge into it would change files under that checkout. Commit or discard them there, then try again.`,
    ]);
  });

  it("refuses a target that is nowhere", async () => {
    const source = await aBranchWithACommit();

    await expect(
      checks.check(request({ sourceBranch: source, targetBranch: "gone", action: "merge" })),
    ).resolves.toContain(`gone isn't a branch of ${project.name} or of its remote.`);
  });
});

describe("BranchPublicationChecks.listChoices", PUBLISHING_TEST, () => {
  it("lists the branches known here without fetching, the base branch first, and the pair's figures", async () => {
    const source = aBranchName();
    await commitOnOrigin(testbed.repository, source, "first.txt");
    await commitOnOrigin(testbed.repository, source, "second.txt");
    await commitOnOrigin(testbed.repository, "main", "moved.txt");
    const unfetched = await checks.listChoices(project.id, {
      source: undefined,
      target: "main",
      action: "merge",
    });
    expect(unfetched.branches.map(({ name }) => name)).not.toContain(source);
    gitIn(
      testbed.repository.path,
      "fetch",
      "--quiet",
      "origin",
      "+refs/heads/*:refs/remotes/origin/*",
    );

    const choices = await checks.listChoices(project.id, {
      source,
      target: "main",
      action: "open-pull-request",
    });

    expect(choices.baseBranch).toBe("main");
    expect(choices.branches[0]).toEqual({
      name: "main",
      kind: "both",
      refusal: "The source and the target are the same branch.",
    });
    expect(choices.branches).toContainEqual({ name: source, kind: "remote", refusal: undefined });
    expect(choices.pullRequestRefusal).toBeUndefined();
    expect(choices.pair).toEqual({
      sourceRefusal: undefined,
      targetRefusal: undefined,
      suggestedCommitMessage: "Add first.txt\n\n- Add first.txt\n- Add second.txt",
      commitCount: 2,
      targetMovedSinceFork: true,
    });
  });

  it("leaves the pair out while the source isn't chosen", async () => {
    const choices = await checks.listChoices(project.id, {
      source: undefined,
      target: "main",
      action: "merge",
    });

    expect(choices.pair).toBeUndefined();
  });
});

describe("suggestedMessage", () => {
  it("takes one commit's subject, and counts the commits it doesn't list", () => {
    expect(suggestedMessage(["Add a"], 1)).toBe("Add a");
    expect(suggestedMessage(["Add c", "Add b"], 3)).toBe(
      "Add b\n\n- Add b\n- Add c\n- and 1 more commit",
    );
  });
});

/** A held Task with a commit, an uncommitted edit Pause kept, and a Publish a branch Task of it. */
async function aHeldTaskPublished(target = "main") {
  const held = await testbed.aTaskWithACommit(project);
  const heldPath = testbed.worktrees.pathOf(project, held.taskId);
  await writeFile(join(heldPath, "half-done.txt"), "not committed\n");
  const publisher = `publisher-${held.taskId}`;
  testbed.taskBases.branchPublications.set(publisher, { source: held.branch, target });
  return { held, heldPath, publisher };
}

describe("A Publish a branch Task's worktree", PUBLISHING_TEST, () => {
  it("holds the source, the held Task's worktree detached at the same commit with its edits", async () => {
    const { held, heldPath, publisher } = await aHeldTaskPublished();

    const worktree = await testbed.worktrees.open(project, publisher);

    expect(worktree.branch).toBe(held.branch);
    expect(gitIn(worktree.path, "rev-parse", "HEAD")).toBe(held.commit);
    expect(await testbed.git.head(heldPath)).toEqual({ commit: held.commit, branch: undefined });
    await expect(readFile(join(heldPath, "half-done.txt"), "utf8")).resolves.toBe(
      "not committed\n",
    );
  });

  it("shows the changes from the source to the target", async () => {
    const target = await aBranchWithACommit();
    const { held, publisher } = await aHeldTaskPublished(target);

    await expect(testbed.worktrees.changeBases(project, publisher)).resolves.toEqual([
      `refs/remotes/origin/${target}`,
    ]);
    await expect(testbed.worktrees.branchOf(project, publisher)).resolves.toBe(held.branch);
    const changes = await testbed.worktrees.changes(project, publisher);
    expect(changes.files.map(({ path }) => path)).toEqual([`task-${testbed.taskCount}.txt`]);
  });

  it("gives the held Task's worktree its branch back once the Task ends, at the Stages' commits", async () => {
    const { held, heldPath, publisher } = await aHeldTaskPublished();
    const worktree = await testbed.worktrees.open(project, publisher);
    await writeFile(join(worktree.path, "from-a-stage.txt"), "a Stage's\n");
    const stageCommit = await testbed.git.commit(worktree.path, "A Stage", serviceVariables);

    await expect(testbed.worktrees.releaseSourceBranch(project, publisher)).resolves.toBe(
      undefined,
    );

    expect(await stat(worktree.path).catch(() => undefined)).toBeUndefined();
    expect(await testbed.git.head(heldPath)).toEqual({ commit: stageCommit, branch: held.branch });
    await expect(readFile(join(heldPath, "half-done.txt"), "utf8")).resolves.toBe(
      "not committed\n",
    );
    await expect(testbed.worktrees.movedToOf(project, held.taskId)).resolves.toBe(stageCommit);
  });

  it("leaves the held worktree detached, saying why, while its edits clash, until they are gone", async () => {
    const { held, heldPath, publisher } = await aHeldTaskPublished();
    const worktree = await testbed.worktrees.open(project, publisher);
    await writeFile(join(worktree.path, "half-done.txt"), "a Stage's own\n");
    await testbed.git.commit(worktree.path, "A Stage", serviceVariables);

    const reason = await testbed.worktrees.releaseSourceBranch(project, publisher);

    expect(reason).toContain("The Task's worktree stays detached");
    expect((await testbed.git.head(heldPath)).branch).toBeUndefined();
    gitIn(heldPath, "clean", "--force", "--quiet");
    await expect(testbed.worktrees.reattachHeldWorktree(project, held.taskId)).resolves.toBe(
      undefined,
    );
    expect((await testbed.git.head(heldPath)).branch).toBe(held.branch);
  });
});
