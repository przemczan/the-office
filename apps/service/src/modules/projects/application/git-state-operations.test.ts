import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { externalCallsForTests } from "../../../platform/external-calls/external-calls.fixtures.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { officeIdentityForTests } from "../../office-identity/index.fixtures.js";
import { CommandLineGit } from "../adapters/git/command-line-git.js";
import { RepositoryLocks } from "../adapters/git/repository-locks.js";
import {
  commitOnOrigin,
  createTemporaryRepository,
  gitIn,
  REAL_GIT_TEST,
  type TemporaryRepository,
} from "../adapters/git/temporary-repository.fixtures.js";
import { ShellCommandRunner } from "../adapters/shell/shell-command-runner.js";
import { GitStateOperationRecorded } from "../domain/git-state-operation-events.js";
import { gitStateAuthorOf, type GitStateOperationRecord } from "../domain/git-state-operation.js";
import { ProjectNotFound } from "../domain/project-not-found.js";
import { aProject } from "../domain/project.fixtures.js";
import type { Project } from "../domain/project.js";
import { Git, GitCommandFailed } from "../ports/git.js";
import { InMemoryGitStateOperationRepository } from "../ports/git-state-operation-repository.fixtures.js";
import { UserNamesForTests } from "../ports/user-names.fixtures.js";
import { GitStateOperations, type GitStateOperationRequest } from "./git-state-operations.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import type { ProjectService } from "./project-service.js";
import { TargetBranchCheckouts } from "./target-branch-checkouts.js";
import { TaskBasesForTests } from "./task-bases.fixtures.js";
import { taskCommandsOver } from "./task-command-runner.fixtures.js";
import { ScriptedTaskRunEnvironments } from "./task-run-environments.fixtures.js";
import { Worktrees } from "./worktrees.js";

// The git-state operations' safety rules (design agents-and-git-state §5), one group per rule, on
// real git: a folder-added Project whose main tracks a bare origin, and clones The Office made of
// that origin in its repositories folder.

/** The Git calls that change a working copy or a ref, each asked whether the lock is held. */
const CHANGING = new Set(["removeWorktree", "discard", "detachHead", "fastForward", "moveRef"]);

interface GitCall {
  readonly method: string;
  readonly args: readonly unknown[];
  /** For a changing call: whether the repository's lock was held as it was made. */
  readonly locked?: boolean;
}

let repository: TemporaryRepository;
let officeData: OfficeDataDirectory;
let calls: GitCall[];
/** Every changing call and run environment stop, in order. */
let steps: string[];
/** A changing call to fail once with git's words, as git refusing it would. */
let failNext: string | undefined;
let runEnvironments: ScriptedTaskRunEnvironments;
let records: InMemoryGitStateOperationRepository;
let recorded: GitStateOperationRecorded[];
/** For each event, whether its repository's lock was held as it arrived. */
let lockHeldAsAnnounced: boolean[];
/** The Git under the recorder, asked about the lock without being recorded. */
let plainGit: CommandLineGit;
let taskBases: TaskBasesForTests;
let worktrees: Worktrees;
let operations: GitStateOperations;
const userNames = new UserNamesForTests();
let own: Project;
const projectsById = new Map<string, Project>();
let count = 0;

const request: GitStateOperationRequest = {
  why: "The Publish a branch Task needs the branch free.",
  author: gitStateAuthorOf(
    {
      kind: "person",
      roleKey: "caretaker",
      askedBy: { userId: "user-1", name: "Ann Lee" },
      allowedBy: { userId: "user-1", name: "Ann Lee" },
    },
    { threadId: "thread-1" },
  ),
};

/** CommandLineGit, every call recorded; a changing one with whether the lock is held. */
function recordingGit(git: CommandLineGit): Git {
  return new Proxy(git, {
    get(target, property, receiver) {
      const value: unknown = Reflect.get(target, property, receiver);
      if (typeof value !== "function" || typeof property !== "string") return value;
      const method = property;
      const call = (...args: unknown[]): unknown => value.apply(target, args);
      if (!CHANGING.has(method)) {
        return (...args: unknown[]) => {
          calls.push({ method, args });
          return call(...args);
        };
      }
      return async (...args: unknown[]) => {
        const locked = await target.isLocked(args[0] as string);
        calls.push({ method, args, locked });
        steps.push(method);
        if (failNext === method) {
          failNext = undefined;
          throw new GitCommandFailed([method], 128, `fatal: ${method} was refused`);
        }
        return call(...args);
      };
    },
  });
}

beforeAll(async () => {
  repository = await createTemporaryRepository();
  gitIn(repository.path, "fetch", "--quiet", "origin");
  gitIn(repository.path, "branch", "--quiet", "--set-upstream-to=origin/main", "main");
  await writeFile(join(repository.path, ".gitignore"), "node_modules/\n");
  gitIn(repository.path, "add", ".gitignore");
  gitIn(repository.path, "commit", "--quiet", "--message", "Ignore dependencies");
  gitIn(repository.path, "push", "--quiet", "origin", "main");
  officeData = new OfficeDataDirectory(join(repository.folder, "office-data"));
  plainGit = new CommandLineGit(
    new RepositoryLocks(),
    officeIdentityForTests(),
    externalCallsForTests(),
  );
  const git = recordingGit(plainGit);
  const commands = new ProjectCommandRunner(new ShellCommandRunner());
  runEnvironments = new ScriptedTaskRunEnvironments(new ShellCommandRunner());
  runEnvironments.onStop = (taskId) => steps.push(`stop ${taskId}`);
  taskBases = new TaskBasesForTests(git);
  worktrees = new Worktrees(
    git,
    commands,
    taskCommandsOver(commands, git, runEnvironments.registry()),
    officeData,
    taskBases,
  );
  own = aProject({ id: "own", name: "Shop", path: repository.path, installCommand: "" });
  projectsById.set(own.id, own);
  const projects = {
    read: (id: string) => {
      const found = projectsById.get(id);
      return found ? Promise.resolve(found) : Promise.reject(new ProjectNotFound(id));
    },
  } as unknown as ProjectService;
  records = new InMemoryGitStateOperationRepository();
  const events = new EventBus();
  events.subscribe(GitStateOperationRecorded, async (event) => {
    recorded.push(event);
    const project = projectsById.get(event.projectId);
    if (project !== undefined) lockHeldAsAnnounced.push(await plainGit.isLocked(project.path));
  });
  operations = new GitStateOperations(
    projects,
    git,
    worktrees,
    commands,
    taskBases,
    new TargetBranchCheckouts(git, worktrees, officeData),
    runEnvironments.registry(),
    records,
    events,
    userNames,
  );
});

beforeEach(() => {
  calls = [];
  steps = [];
  recorded = [];
  lockHeldAsAnnounced = [];
  failNext = undefined;
});

afterAll(async () => {
  await repository.remove();
});

function aName(prefix: string): string {
  count += 1;
  return `${prefix}-${count}`;
}

/** A clone of the origin The Office made in its repositories folder, as a Project of its own. */
async function anOfficeClone(): Promise<Project> {
  const id = aName("clone");
  const path = join(officeData.folder("repositories"), "host", "owner", id);
  await mkdir(join(path, ".."), { recursive: true });
  gitIn(
    repository.folder,
    "clone",
    "--quiet",
    "--config",
    "core.autocrlf=false",
    repository.originPath,
    path,
  );
  gitIn(path, "config", "user.name", "The Office");
  gitIn(path, "config", "user.email", "office@localhost");
  const clone = aProject({ id, name: `Clone ${id}`, path, installCommand: "" });
  projectsById.set(id, clone);
  return clone;
}

/** A Task's worktree in the folder-added Project, on its own branch. */
async function aTaskWorktree(): Promise<{ readonly taskId: string; readonly path: string }> {
  const taskId = aName("task");
  const { path } = await worktrees.open(own, taskId);
  return { taskId, path };
}

/** A branch made on the origin, fetched, and made locally at the same commit in `project`. */
async function aRemoteBranch(
  project: Project,
  prefix: string,
): Promise<{ branch: string; commit: string }> {
  const branch = aName(prefix);
  const commit = await commitOnOrigin(repository, branch, `${branch}.txt`);
  gitIn(project.path, "fetch", "--quiet", "origin");
  gitIn(project.path, "branch", "--quiet", branch, `origin/${branch}`);
  return { branch, commit };
}

/** A commit on `branch` made here only, without checking it out; the branch moves to it. */
function aLocalCommit(project: Project, branch: string): string {
  const tree = gitIn(project.path, "rev-parse", `${branch}^{tree}`);
  const commit = gitIn(project.path, "commit-tree", tree, "-p", branch, "-m", "Local only");
  gitIn(project.path, "update-ref", `refs/heads/${branch}`, commit);
  return commit;
}

function headOf(folder: string): string {
  return gitIn(folder, "rev-parse", "HEAD");
}

function uncommitted(folder: string): string[] {
  return gitIn(folder, "status", "--porcelain=v1", "--untracked-files=all")
    .split("\n")
    .filter(Boolean)
    .map((line) => line.slice(3))
    .toSorted();
}

/** Every ref and the folders' status, to tell nothing changed. */
function snapshot(project: Project, ...folders: string[]): string {
  return [
    gitIn(project.path, "for-each-ref", "--format=%(refname) %(objectname)"),
    ...[project.path, ...folders].map(
      (folder) =>
        `${gitIn(folder, "rev-parse", "HEAD")} ${gitIn(folder, "status", "--porcelain=v1", "--untracked-files=all")}`,
    ),
  ].join("\n--\n");
}

async function exists(path: string): Promise<boolean> {
  return (await stat(path).catch(() => undefined)) !== undefined;
}

/** Work's part: the row started, then the Task's release. */
async function release(taskId: string, expectedHead: string) {
  const { id } = await operations.startTaskRecord({
    projectId: own.id,
    taskId,
    operation: "release-worktree",
    expectedHead,
    ...request,
  });
  return operations.releaseWorktree(own.id, taskId, { expectedHead, recordId: id });
}

/** Work's part: the row started, then the Task's discard. */
async function discardTask(taskId: string, expectedHead: string, paths: readonly string[]) {
  const { id } = await operations.startTaskRecord({
    projectId: own.id,
    taskId,
    operation: "discard-task-changes",
    expectedHead,
    paths,
    ...request,
  });
  return operations.discardTaskChanges(own.id, taskId, { expectedHead, paths, recordId: id });
}

describe("Rule 1: only The Office's folders change", REAL_GIT_TEST, () => {
  it("refuses to discard or detach in a folder-added Project's checkout, the user's", async () => {
    const mine = join(own.path, "mine.txt");
    await writeFile(mine, "the user's\n");
    try {
      const before = snapshot(own);
      const head = headOf(own.path);
      const outside = `${own.path} is outside The Office's folders`;

      const discard = await operations.discardCloneChanges(
        own.id,
        { expectedHead: head, paths: ["mine.txt"] },
        request,
      );
      const detach = await operations.detachOfficeClone(own.id, { expectedHead: head }, request);

      expect(discard).toEqual({
        outcome: "refused",
        reasons: [expect.stringContaining(`${outside}: discard the changes there yourself.`)],
      });
      expect(detach).toEqual({
        outcome: "refused",
        reasons: [expect.stringContaining(`${outside}: check out another branch there yourself.`)],
      });
      expect(await operations.detachOfficeCloneRefusals(own.id, { expectedHead: head })).toEqual(
        detach.outcome === "refused" ? detach.reasons : [],
      );
      expect(snapshot(own)).toBe(before);
    } finally {
      await rm(mine, { force: true });
    }
  });

  it("refuses to fast-forward a branch the user's own checkout has checked out", async () => {
    const from = headOf(own.path);
    const to = await commitOnOrigin(repository, "main", `${aName("main")}.txt`);
    const before = snapshot(own);

    const answer = await operations.fastForwardBranch(
      own.id,
      { branch: "main", from, to },
      request,
    );

    expect(answer).toEqual({
      outcome: "refused",
      reasons: [
        expect.stringContaining(
          `main is checked out in Shop's own checkout (${own.path}), which is outside The Office's folders`,
        ),
      ],
    });
    expect(snapshot(own)).toBe(before);
  });
});

describe("Rule 2: the run environment is stopped before the folder goes", REAL_GIT_TEST, () => {
  it("stops the Task's run environment, then removes its worktree; its branch stays", async () => {
    const { taskId, path } = await aTaskWorktree();
    const head = headOf(path);
    // The stop ends only when the test says so, noting whether the folder was still there.
    let stopAsked!: () => void;
    const asked = new Promise<void>((resolve) => (stopAsked = resolve));
    let endStop!: () => void;
    const stopEnds = new Promise<void>((resolve) => (endStop = resolve));
    let folderAsStopEnded: boolean | undefined;
    const stop = vi.spyOn(runEnvironments, "stop").mockImplementationOnce(async (id) => {
      steps.push(`stop ${id}`);
      stopAsked();
      await stopEnds;
      folderAsStopEnded = await exists(path);
      steps.push(`stopped ${id}`);
    });

    try {
      const releasing = release(taskId, head);
      await asked;
      // Time for a release that didn't wait for the stop to remove the folder meanwhile.
      await new Promise((resolve) => setTimeout(resolve, 100));
      endStop();
      const answer = await releasing;

      expect(answer).toMatchObject({
        outcome: "done",
        after: { head, branch: `office/${taskId}` },
      });
      expect(folderAsStopEnded).toBe(true);
      expect(steps).toEqual([`stop ${taskId}`, `stopped ${taskId}`, "removeWorktree"]);
      expect(await exists(path)).toBe(false);
      expect(gitIn(own.path, "rev-parse", `refs/heads/office/${taskId}`)).toBe(head);
    } finally {
      stop.mockRestore();
    }
  });

  it("releases a Publish a branch Task's worktree, its source branch with its commits staying", async () => {
    const held = await aTaskWorktree();
    const source = `office/${held.taskId}`;
    await writeFile(join(held.path, "held.txt"), "held\n");
    gitIn(held.path, "add", "held.txt");
    gitIn(held.path, "commit", "--quiet", "--message", "The held Task's");
    const heldCommit = headOf(held.path);
    const publisher = aName("publisher");
    taskBases.branchPublications.set(publisher, { source, target: "main" });
    const { path } = await worktrees.open(own, publisher);
    expect(gitIn(held.path, "rev-parse", "--abbrev-ref", "HEAD")).toBe("HEAD");
    await writeFile(join(path, "from-a-stage.txt"), "a Stage's\n");
    gitIn(path, "add", "from-a-stage.txt");
    gitIn(path, "commit", "--quiet", "--message", "A Stage");
    const stageCommit = headOf(path);
    steps = [];

    const answer = await release(publisher, stageCommit);

    if (answer.outcome !== "done") throw new Error(`Not done: ${JSON.stringify(answer)}`);
    expect(answer).toEqual({
      outcome: "done",
      operationId: expect.any(String),
      before: { head: stageCommit, branch: source },
      after: { head: stageCommit, branch: source },
    });
    expect(steps).toEqual([`stop ${publisher}`, "removeWorktree"]);
    expect(await exists(path)).toBe(false);
    expect(gitIn(own.path, "rev-parse", `refs/heads/${source}`)).toBe(stageCommit);
    expect(gitIn(own.path, "rev-list", "--count", `${heldCommit}..${stageCommit}`)).toBe("1");
    // The held Task's worktree has its branch back, at the Stage's commit.
    expect(gitIn(held.path, "rev-parse", "--abbrev-ref", "HEAD")).toBe(source);
    expect(headOf(held.path)).toBe(stageCommit);
    expect(rowOf(answer.operationId)).toMatchObject({
      taskId: publisher,
      operation: "release-worktree",
      branch: source,
      outcome: "done",
    });
  });
});

describe("Rule 3: no move of a Task's or an Initiative's branch", REAL_GIT_TEST, () => {
  it.each([
    ["office/task-1", "office/task-1 is a Task's branch: it moves only with that Task"],
    [
      "initiative/checkout",
      "initiative/checkout is an Initiative's branch: it moves only with that Initiative",
    ],
  ])("refuses to fast-forward %s, asking git nothing", async (branch, words) => {
    const head = headOf(own.path);

    const refusals = await operations.fastForwardBranchRefusals(own.id, {
      branch,
      from: head,
      to: head,
    });
    expect(refusals).toEqual([expect.stringContaining(words)]);
    expect(calls).toEqual([]);

    const answer = await operations.fastForwardBranch(
      own.id,
      { branch, from: head, to: head },
      request,
    );

    expect(answer).toEqual({ outcome: "refused", reasons: refusals });
    // Only the lock is taken, before judging.
    expect(calls).toEqual([{ method: "exclusively", args: [own.path, expect.any(Function)] }]);
    expect(records.rows.filter(({ branch: each }) => each === branch)).toEqual([]);
  });
});

describe("Rule 4: no ref moved under a working copy", REAL_GIT_TEST, () => {
  it("refuses a branch checked out in a Task's worktree", async () => {
    const { branch, commit } = await aRemoteBranch(own, "held");
    const folder = worktrees.pathOf(own, aName("task"));
    gitIn(own.path, "worktree", "add", "--quiet", folder, branch);
    const to = await commitOnOrigin(repository, branch, `${branch}-2.txt`);

    const answer = await operations.fastForwardBranch(
      own.id,
      { branch, from: commit, to },
      request,
    );

    expect(answer).toEqual({
      outcome: "refused",
      reasons: [expect.stringContaining(`${branch} is checked out in a Task's worktree`)],
    });
    expect(gitIn(own.path, "rev-parse", `refs/heads/${branch}`)).toBe(commit);
  });

  it("refuses a branch checked out in a folder elsewhere", async () => {
    const { branch, commit } = await aRemoteBranch(own, "away");
    const folder = join(repository.folder, aName("elsewhere"));
    gitIn(own.path, "worktree", "add", "--quiet", folder, branch);
    const to = await commitOnOrigin(repository, branch, `${branch}-2.txt`);

    const answer = await operations.fastForwardBranch(
      own.id,
      { branch, from: commit, to },
      request,
    );

    expect(answer).toEqual({
      outcome: "refused",
      reasons: [expect.stringContaining(`${branch} is checked out in ${folder}`)],
    });
    expect(gitIn(own.path, "rev-parse", `refs/heads/${branch}`)).toBe(commit);
  });

  it("refuses a branch checked out in The Office's clone with changes nobody committed", async () => {
    const clone = await anOfficeClone();
    await writeFile(join(clone.path, "draft.txt"), "draft\n");
    const from = headOf(clone.path);
    const to = await commitOnOrigin(repository, "main", `${aName("main")}.txt`);

    const answer = await operations.fastForwardBranch(
      clone.id,
      { branch: "main", from, to },
      request,
    );

    expect(answer).toEqual({
      outcome: "refused",
      reasons: [expect.stringContaining("which has changes nobody committed")],
    });
    expect(headOf(clone.path)).toBe(from);
  });

  it("fast-forwards a clean clone of The Office's, its files with it", async () => {
    const clone = await anOfficeClone();
    const from = headOf(clone.path);
    const file = `${aName("main")}.txt`;
    const to = await commitOnOrigin(repository, "main", file);

    const answer = await operations.fastForwardBranch(
      clone.id,
      { branch: "main", from, to },
      request,
    );

    expect(answer).toMatchObject({ outcome: "done", after: { head: to, branch: "main" } });
    expect(gitIn(clone.path, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
    expect(headOf(clone.path)).toBe(to);
    expect(await readFile(join(clone.path, file), "utf8")).toBe("from the origin\n");
    expect(uncommitted(clone.path)).toEqual([]);
  });
});

describe("Rule 5: no uncommitted work lost unless confirmed", REAL_GIT_TEST, () => {
  it("refuses to release a worktree with an untracked file", async () => {
    const { taskId, path } = await aTaskWorktree();
    await writeFile(join(path, "new.txt"), "new\n");

    const answer = await release(taskId, headOf(path));

    expect(answer).toEqual({
      outcome: "refused",
      reasons: [
        expect.stringContaining(`${path} has changes nobody committed, untracked files included`),
      ],
    });
    expect(await exists(join(path, "new.txt"))).toBe(true);
    expect(steps).toEqual([]);
  });

  it("refuses to detach The Office's clone with an untracked file", async () => {
    const clone = await anOfficeClone();
    await writeFile(join(clone.path, "new.txt"), "new\n");
    const head = headOf(clone.path);

    const answer = await operations.detachOfficeClone(clone.id, { expectedHead: head }, request);

    expect(answer).toEqual({
      outcome: "refused",
      reasons: [expect.stringContaining("Discard them first (discard_clone_changes)")],
    });
    expect(gitIn(clone.path, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
    expect(await operations.ownCheckoutOf(clone.id)).toEqual({
      folder: clone.path,
      branch: "main",
    });
  });

  it("drops exactly the listed paths, untracked ones included, and keeps ignored files", async () => {
    const { taskId, path } = await aTaskWorktree();
    const head = headOf(path);
    await writeFile(join(path, "src", "index.ts"), "export const changed = 1;\n");
    await writeFile(join(path, "new.txt"), "new\n");
    await mkdir(join(path, "node_modules"), { recursive: true });
    await writeFile(join(path, "node_modules", "kept.js"), "kept\n");
    const paths = ["new.txt", "src/index.ts"];

    expect(
      await operations.discardTaskChangesRefusals(own.id, taskId, { expectedHead: head, paths }),
    ).toEqual([]);
    const answer = await discardTask(taskId, head, paths);

    expect(answer).toMatchObject({ outcome: "done", after: { head, paths } });
    expect(uncommitted(path)).toEqual([]);
    expect(await readFile(join(path, "node_modules", "kept.js"), "utf8")).toBe("kept\n");
    expect(headOf(path)).toBe(head);
  });

  it("refuses a discard listing one path more or one fewer than is uncommitted", async () => {
    const { taskId, path } = await aTaskWorktree();
    const head = headOf(path);
    await writeFile(join(path, "one.txt"), "1\n");
    await writeFile(join(path, "two.txt"), "2\n");
    const stale = "The uncommitted paths of";

    const more = await discardTask(taskId, head, ["one.txt", "two.txt", "three.txt"]);
    const fewer = await discardTask(taskId, head, ["one.txt"]);

    expect(more).toEqual({ outcome: "refused", reasons: [expect.stringContaining(stale)] });
    expect(fewer).toEqual({ outcome: "refused", reasons: [expect.stringContaining(stale)] });
    expect(uncommitted(path)).toEqual(["one.txt", "two.txt"]);
    expect(steps).toEqual([]);
  });

  it("drops 500 paths, as many as an approval lists", async () => {
    const { taskId, path } = await aTaskWorktree();
    const head = headOf(path);
    const paths = Array.from({ length: 500 }, (_, n) => `file-${n}.txt`);
    await Promise.all(paths.map((each) => writeFile(join(path, each), "x\n")));

    expect(
      await operations.discardTaskChangesRefusals(own.id, taskId, { expectedHead: head, paths }),
    ).toEqual([]);
    const answer = await discardTask(taskId, head, paths);

    expect(answer).toMatchObject({ outcome: "done", after: { head, paths: paths.toSorted() } });
    expect(uncommitted(path)).toEqual([]);
  });

  it("refuses 501 paths, too many to list on an approval", async () => {
    const { taskId, path } = await aTaskWorktree();
    const head = headOf(path);
    const paths = Array.from({ length: 501 }, (_, n) => `file-${n}.txt`);
    await Promise.all(paths.map((each) => writeFile(join(path, each), "x\n")));

    const answer = await discardTask(taskId, head, paths);

    expect(answer).toEqual({
      outcome: "refused",
      reasons: [
        expect.stringContaining("501 uncommitted paths are too many to list on an approval"),
      ],
    });
    expect(uncommitted(path)).toHaveLength(501);
  });
});

describe("Rule 6: fast-forward only", REAL_GIT_TEST, () => {
  it("refuses a branch diverged from its remote's copy", async () => {
    const { branch } = await aRemoteBranch(own, "diverged");
    const from = aLocalCommit(own, branch);
    const to = await commitOnOrigin(repository, branch, `${branch}-2.txt`);

    const answer = await operations.fastForwardBranch(own.id, { branch, from, to }, request);

    expect(answer).toEqual({
      outcome: "refused",
      reasons: [expect.stringContaining(`has diverged from ${branch} on origin`)],
    });
    expect(gitIn(own.path, "rev-parse", `refs/heads/${branch}`)).toBe(from);
  });

  it("refuses a local branch ahead of its remote's copy", async () => {
    const { branch, commit } = await aRemoteBranch(own, "ahead");
    const from = aLocalCommit(own, branch);

    const answer = await operations.fastForwardBranch(
      own.id,
      { branch, from, to: commit },
      request,
    );

    expect(answer).toEqual({
      outcome: "refused",
      reasons: [expect.stringContaining(`${branch} has commits origin/${branch} lacks`)],
    });
    expect(gitIn(own.path, "rev-parse", `refs/heads/${branch}`)).toBe(from);
  });

  it("refuses when nothing would move", async () => {
    const { branch, commit } = await aRemoteBranch(own, "level");

    const answer = await operations.fastForwardBranch(
      own.id,
      { branch, from: commit, to: commit },
      request,
    );

    expect(answer).toEqual({
      outcome: "refused",
      reasons: [expect.stringContaining(`${branch} is already at origin/${branch}`)],
    });
  });

  it("refuses a branch with no local copy, making none", async () => {
    const branch = aName("remote-only");
    const to = await commitOnOrigin(repository, branch, `${branch}.txt`);

    const answer = await operations.fastForwardBranch(own.id, { branch, from: to, to }, request);

    expect(answer).toEqual({
      outcome: "refused",
      reasons: [expect.stringContaining(`Shop has no local branch ${branch}`)],
    });
    expect(gitIn(own.path, "branch", "--list", branch)).toBe("");
  });

  it("refuses a branch with no remote copy", async () => {
    const branch = aName("local-only");
    gitIn(own.path, "branch", "--quiet", branch, "main");
    const head = gitIn(own.path, "rev-parse", branch);

    const answer = await operations.fastForwardBranch(
      own.id,
      { branch, from: head, to: head },
      request,
    );

    expect(answer).toEqual({
      outcome: "refused",
      reasons: [expect.stringContaining(`origin has no ${branch}`)],
    });
  });

  it("moves the ref alone when the branch is checked out nowhere", async () => {
    const { branch, commit: from } = await aRemoteBranch(own, "free");
    const to = await commitOnOrigin(repository, branch, `${branch}-2.txt`);
    gitIn(own.path, "fetch", "--quiet", "origin");

    expect(await operations.fastForwardBranchRefusals(own.id, { branch, from, to })).toEqual([]);
    const answer = await operations.fastForwardBranch(own.id, { branch, from, to }, request);

    expect(answer).toMatchObject({
      outcome: "done",
      before: { head: from, branch },
      after: { head: to, branch },
    });
    expect(gitIn(own.path, "rev-parse", `refs/heads/${branch}`)).toBe(to);
    expect(calls.filter(({ method }) => CHANGING.has(method))).toEqual([
      { method: "moveRef", args: [own.path, `refs/heads/${branch}`, to, from], locked: true },
    ]);
  });

  it("counts the commits a fast-forward brings for its approval card, and none git doesn't know", async () => {
    const { branch, commit: from } = await aRemoteBranch(own, "counted");
    const to = await commitOnOrigin(repository, branch, `${branch}-2.txt`);
    gitIn(own.path, "fetch", "--quiet", "origin");

    expect(await operations.commitsBetween(own.id, { from, to }, 5)).toEqual({
      count: 1,
      subjects: [expect.any(String)],
    });
    expect(
      await operations.commitsBetween(own.id, { from, to: "f".repeat(40) }, 5),
    ).toBeUndefined();
  });
});

describe("Rule 7: no branch deletion and no push", REAL_GIT_TEST, () => {
  it("runs all five operations without a push, a remote deletion, or a ref removed or forced", async () => {
    const released = await aTaskWorktree();
    const discarded = await aTaskWorktree();
    await writeFile(join(discarded.path, "new.txt"), "new\n");
    const cleaned = await anOfficeClone();
    await writeFile(join(cleaned.path, "new.txt"), "new\n");
    const detached = await anOfficeClone();
    const { branch, commit: from } = await aRemoteBranch(own, "seven");
    const to = await commitOnOrigin(repository, branch, `${branch}-2.txt`);
    const branchesBefore = [own, cleaned, detached].map(localBranches);
    calls = [];

    const answers = [
      await release(released.taskId, headOf(released.path)),
      await discardTask(discarded.taskId, headOf(discarded.path), ["new.txt"]),
      await operations.discardCloneChanges(
        cleaned.id,
        { expectedHead: headOf(cleaned.path), paths: ["new.txt"] },
        request,
      ),
      await operations.detachOfficeClone(
        detached.id,
        { expectedHead: headOf(detached.path) },
        request,
      ),
      await operations.fastForwardBranch(own.id, { branch, from, to }, request),
    ];

    expect(answers.map(({ outcome }) => outcome)).toEqual(["done", "done", "done", "done", "done"]);
    const methods = calls.map(({ method }) => method);
    for (const forbidden of ["push", "pushCommit", "deleteRemoteBranch"]) {
      expect(methods).not.toContain(forbidden);
    }
    const headsTouched = calls.filter(
      ({ method, args }) =>
        ["removeRef", "setRef", "createRef"].includes(method) &&
        String(args[1]).startsWith("refs/heads/"),
    );
    expect(headsTouched).toEqual([]);
    // Only the fast-forwarded branch moved, to `to`; every branch is still there.
    const [ownBefore, cleanedBefore, detachedBefore] = branchesBefore;
    expect(ownBefore?.get(branch)).toBe(from);
    expect(localBranches(own)).toEqual(new Map([...(ownBefore ?? []), [branch, to]]));
    expect(localBranches(cleaned)).toEqual(cleanedBefore);
    expect(localBranches(detached)).toEqual(detachedBefore);
  });
});

/** The Project's local branches, each at its commit. */
function localBranches(project: Project): Map<string, string> {
  return new Map(
    gitIn(project.path, "for-each-ref", "--format=%(refname:short) %(objectname)", "refs/heads")
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [name = "", commit = ""] = line.split(" ");
        return [name, commit] as const;
      }),
  );
}

describe("Rule 8: one writer at a time", REAL_GIT_TEST, () => {
  it("makes every changing call inside the repository's lock", async () => {
    const { taskId, path } = await aTaskWorktree();
    await writeFile(join(path, "new.txt"), "new\n");
    const head = headOf(path);
    const clone = await anOfficeClone();
    await writeFile(join(clone.path, "new.txt"), "new\n");
    const from = headOf(clone.path);
    const to = await commitOnOrigin(repository, "main", `${aName("main")}.txt`);
    calls = [];

    const answers = [
      await discardTask(taskId, head, ["new.txt"]),
      await release(taskId, head),
      await operations.discardCloneChanges(
        clone.id,
        { expectedHead: from, paths: ["new.txt"] },
        request,
      ),
      await operations.fastForwardBranch(clone.id, { branch: "main", from, to }, request),
      await operations.detachOfficeClone(clone.id, { expectedHead: to }, request),
    ];

    expect(answers.map(({ outcome }) => outcome)).toEqual(["done", "done", "done", "done", "done"]);
    const changing = calls.filter(({ method }) => CHANGING.has(method));
    expect(changing.map(({ method }) => method)).toEqual([
      "discard",
      "removeWorktree",
      "discard",
      "fastForward",
      "detachHead",
    ]);
    expect(changing.every(({ locked }) => locked === true)).toBe(true);
    expect(
      calls.filter(({ method }) => method === "exclusively").map(({ args }) => args[0]),
    ).toEqual([own.path, own.path, clone.path, clone.path, clone.path]);
  });
});

describe("Rule 9: judged afresh, against what was read", REAL_GIT_TEST, () => {
  const stale = "changed since it was read; read the git state again.";

  it("refuses a stale expectedHead, changing nothing", async () => {
    const { taskId, path } = await aTaskWorktree();
    const before = snapshot(own, path);

    const answer = await release(taskId, "0".repeat(40));

    expect(answer).toEqual({
      outcome: "refused",
      reasons: [`The HEAD of ${path} ${stale}`],
    });
    expect(snapshot(own, path)).toBe(before);
    expect(steps).toEqual([]);
  });

  it("refuses a Task's discard at a stale expectedHead, changing nothing", async () => {
    const { taskId, path } = await aTaskWorktree();
    await writeFile(join(path, "one.txt"), "1\n");
    const before = snapshot(own, path);

    const answer = await discardTask(taskId, "0".repeat(40), ["one.txt"]);

    expect(answer).toEqual({ outcome: "refused", reasons: [`The HEAD of ${path} ${stale}`] });
    expect(snapshot(own, path)).toBe(before);
    expect(uncommitted(path)).toEqual(["one.txt"]);
    expect(steps).toEqual([]);
  });

  it("refuses a clone's discard or detach at a stale expectedHead, changing nothing", async () => {
    const dirty = await anOfficeClone();
    await writeFile(join(dirty.path, "one.txt"), "1\n");
    const clean = await anOfficeClone();
    const dirtyBefore = snapshot(dirty);
    const cleanBefore = snapshot(clean);

    const discard = await operations.discardCloneChanges(
      dirty.id,
      { expectedHead: "0".repeat(40), paths: ["one.txt"] },
      request,
    );
    const detach = await operations.detachOfficeClone(
      clean.id,
      { expectedHead: "0".repeat(40) },
      request,
    );

    expect(discard).toEqual({
      outcome: "refused",
      reasons: [`The HEAD of ${dirty.path} ${stale}`],
    });
    expect(detach).toEqual({
      outcome: "refused",
      reasons: [`The HEAD of ${clean.path} ${stale}`],
    });
    expect(snapshot(dirty)).toBe(dirtyBefore);
    expect(snapshot(clean)).toBe(cleanBefore);
    expect(steps).toEqual([]);
    expect(
      records.rows.filter(({ projectId }) => [dirty.id, clean.id].includes(projectId)),
    ).toEqual([]);
  });

  it("refuses paths that changed between the check and the call, changing nothing", async () => {
    const { taskId, path } = await aTaskWorktree();
    const head = headOf(path);
    await writeFile(join(path, "one.txt"), "1\n");
    const paths = ["one.txt"];
    expect(
      await operations.discardTaskChangesRefusals(own.id, taskId, { expectedHead: head, paths }),
    ).toEqual([]);
    await writeFile(join(path, "two.txt"), "2\n");
    const before = snapshot(own, path);

    const answer = await discardTask(taskId, head, paths);

    expect(answer).toEqual({
      outcome: "refused",
      reasons: [`The uncommitted paths of ${path} ${stale}`],
    });
    expect(snapshot(own, path)).toBe(before);
  });

  it("refuses a stale from or to, changing nothing", async () => {
    const { branch, commit } = await aRemoteBranch(own, "stale");
    const to = await commitOnOrigin(repository, branch, `${branch}-2.txt`);
    const before = snapshot(own);

    const staleFrom = await operations.fastForwardBranch(own.id, { branch, from: to, to }, request);
    const staleTo = await operations.fastForwardBranch(
      own.id,
      { branch, from: commit, to: commit.replace(/^./, (c) => (c === "0" ? "1" : "0")) },
      request,
    );

    expect(staleFrom).toEqual({ outcome: "refused", reasons: [`${branch} ${stale}`] });
    expect(staleTo).toEqual({ outcome: "refused", reasons: [`origin/${branch} ${stale}`] });
    expect(gitIn(own.path, "rev-parse", `refs/heads/${branch}`)).toBe(commit);
    // The fetch moved only the remote-tracking ref.
    expect(snapshot(own).replace(`refs/remotes/origin/${branch} ${to}`, "")).toBe(
      before.replace(`refs/remotes/origin/${branch} ${commit}`, ""),
    );
  });
});

function rowOf(id: string): GitStateOperationRecord {
  const row = records.rows.find((each) => each.id === id);
  if (!row) throw new Error(`No row ${id}.`);
  return row;
}

describe("The record", REAL_GIT_TEST, () => {
  it("writes a Project's operation started, then done with the state after, and announces it", async () => {
    const clone = await anOfficeClone();
    const head = headOf(clone.path);

    const answer = await operations.detachOfficeClone(clone.id, { expectedHead: head }, request);

    if (answer.outcome !== "done") throw new Error(`Not done: ${JSON.stringify(answer)}`);
    expect(rowOf(answer.operationId)).toMatchObject({
      projectId: clone.id,
      taskId: null,
      operation: "detach-office-clone",
      branch: "main",
      why: request.why,
      madeBy: { kind: "person", roleKey: "caretaker", threadId: "thread-1" },
      askedBy: "user-1",
      allowedBy: "user-1",
      before: { head, branch: "main" },
      after: { head, branch: null },
      outcome: "done",
      detail: null,
    });
    expect(recorded).toEqual([
      expect.objectContaining({
        projectId: clone.id,
        operationId: answer.operationId,
        taskId: null,
      }),
    ]);
  });

  it("announces each row once the repository's lock is released", async () => {
    const clone = await anOfficeClone();
    const { taskId, path } = await aTaskWorktree();
    failNext = "detachHead";

    const failed = await operations.detachOfficeClone(
      clone.id,
      { expectedHead: headOf(clone.path) },
      request,
    );
    const detached = await operations.detachOfficeClone(
      clone.id,
      { expectedHead: headOf(clone.path) },
      request,
    );
    const refused = await release(taskId, "0".repeat(40));
    const released = await release(taskId, headOf(path));

    expect([failed, detached, refused, released].map(({ outcome }) => outcome)).toEqual([
      "failed",
      "done",
      "refused",
      "done",
    ]);
    // Two of the clone's rows, one event each; two of the Task's, one as each starts and ends.
    expect(recorded).toHaveLength(6);
    expect(lockHeldAsAnnounced).toEqual([false, false, false, false, false, false]);
  });

  it("ends a row failed with git's words when git refuses the change", async () => {
    const clone = await anOfficeClone();
    failNext = "detachHead";

    const answer = await operations.detachOfficeClone(
      clone.id,
      { expectedHead: headOf(clone.path) },
      request,
    );

    expect(answer).toMatchObject({ outcome: "failed", detail: "fatal: detachHead was refused" });
    if (answer.outcome !== "failed") return;
    expect(rowOf(answer.operationId)).toMatchObject({
      outcome: "failed",
      detail: "fatal: detachHead was refused",
      after: null,
    });
  });

  it("ends a Task's row done, or failed with the refusal's words, each announced with the Task", async () => {
    const { taskId, path } = await aTaskWorktree();
    const refusedAnswer = await release(taskId, "0".repeat(40));
    const doneAnswer = await release(taskId, headOf(path));

    const rows = await operations.ofTask(taskId);
    expect(rows.map(({ outcome }) => outcome)).toEqual(["failed", "done"]);
    expect(rows[0]?.detail).toBe(
      refusedAnswer.outcome === "refused" ? refusedAnswer.reasons[0] : "",
    );
    expect(doneAnswer.outcome).toBe("done");
    // Each row announced as it started and as it ended.
    expect(recorded.map((event) => [event.operationId, event.taskId])).toEqual([
      [rows[0]?.id, taskId],
      [rows[0]?.id, taskId],
      [rows[1]?.id, taskId],
      [rows[1]?.id, taskId],
    ]);
    // Work ending a row that already ended changes nothing.
    await operations.endRecord(rows[1]!.id, { outcome: "failed", detail: "late" });
    expect((await operations.ofTask(taskId))[1]).toMatchObject({ outcome: "done" });
  });

  it("marks a row still started as interrupted as The Office starts, and announces it", async () => {
    const row = await records.start({
      id: "0b5a5c6e-1111-4111-8111-111111111111",
      projectId: own.id,
      taskId: null,
      operation: "fast-forward-branch",
      folder: null,
      branch: "release",
      why: "cut off",
      author: request.author,
      before: { head: "a".repeat(40), branch: "release" },
      startedAt: new Date(),
    });

    await operations.markInterrupted();

    expect(rowOf(row.id)).toMatchObject({ outcome: "interrupted" });
    expect(recorded).toContainEqual(expect.objectContaining({ operationId: row.id }));
  });
});

describe("reading the record", () => {
  const ANN = "0b5a5c6e-2222-4222-8222-222222222222";
  const GONE = "0b5a5c6e-3333-4333-8333-333333333333";
  // Later than the rows the tests above wrote, so these are the Project's newest.
  let at = Date.parse("2100-01-01T10:00:00.000Z");

  function aRow(fields: { taskId?: string; author: GitStateOperationRequest["author"] }) {
    at += 1000;
    return records.start({
      id: crypto.randomUUID(),
      projectId: own.id,
      taskId: fields.taskId ?? null,
      operation: fields.taskId === undefined ? "detach-office-clone" : "release-worktree",
      folder: "/office/worktrees/shop/task",
      branch: "main",
      why: "Free the branch.",
      author: fields.author,
      before: { head: "a".repeat(40), branch: "main" },
      startedAt: new Date(at),
    });
  }

  beforeEach(() => {
    userNames.names.clear();
    userNames.names.set(ANN, "Ann Lee");
  });

  it("names the users as they are named now; one nobody knows reads as a former user", async () => {
    const taskId = crypto.randomUUID();
    await aRow({
      taskId,
      author: { madeBy: { kind: "person", roleKey: "caretaker" }, askedBy: ANN, allowedBy: GONE },
    });
    await aRow({ taskId, author: { madeBy: { kind: "user", userId: GONE } } });
    await aRow({
      taskId,
      author: { madeBy: { kind: "person", roleKey: "caretaker" }, askedBy: ANN, allowedBy: "cto" },
    });

    const rows = await operations.ofTask(taskId);

    expect(
      rows.map(({ madeByName, askedByName, allowedByName }) => ({
        madeByName,
        askedByName,
        allowedByName,
      })),
    ).toEqual([
      { madeByName: null, askedByName: "Ann Lee", allowedByName: "a former user" },
      { madeByName: "a former user", askedByName: null, allowedByName: null },
      // A Consultant's Allow once is kept by their Role's key, which names no user.
      { madeByName: null, askedByName: "Ann Lee", allowedByName: null },
    ]);
    userNames.names.set(ANN, "Ann Lee-Ito");
    expect((await operations.ofTask(taskId))[0]?.askedByName).toBe("Ann Lee-Ito");
  });

  it("lists the Project's newest first, at most the limit, and refuses an unknown Project", async () => {
    const older = await aRow({ author: { madeBy: { kind: "user", userId: ANN } } });
    const newer = await aRow({ author: { madeBy: { kind: "user", userId: ANN } } });

    const newest = await operations.newestOf(own.id, 2);

    expect(newest.map(({ id }) => id)).toEqual([newer.id, older.id]);
    expect(newest[0]?.madeByName).toBe("Ann Lee");
    expect((await operations.newestOf(own.id, 1)).map(({ id }) => id)).toEqual([newer.id]);
    await expect(operations.newestOf("no-such-project", 20)).rejects.toThrow(ProjectNotFound);
  });
});
