import { mkdir, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { externalCallsForTests } from "../../../platform/external-calls/external-calls.fixtures.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { officeIdentityForTests } from "../../office-identity/index.fixtures.js";
import { CommandLineGit } from "../adapters/git/command-line-git.js";
import { RepositoryLocks } from "../adapters/git/repository-locks.js";
import {
  commitOnOrigin,
  createTemporaryRepository,
  gitIn,
  type TemporaryRepository,
  REAL_GIT_TEST,
} from "../adapters/git/temporary-repository.fixtures.js";
import { ShellCommandRunner } from "../adapters/shell/shell-command-runner.js";
import { ProjectNotFound } from "../domain/project-not-found.js";
import { aProject } from "../domain/project.fixtures.js";
import type { Project } from "../domain/project.js";
import { GitStates } from "./git-states.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import type { ProjectService } from "./project-service.js";
import { TaskBasesForTests } from "./task-bases.fixtures.js";
import { taskCommandsOver } from "./task-command-runner.fixtures.js";
import { ScriptedTaskRunEnvironments } from "./task-run-environments.fixtures.js";
import { Worktrees } from "./worktrees.js";

// Git state reads (spec §5.5, "Git state by Office tools") on real git: a repository whose main
// tracks a bare origin, with The Office's data folder beside it.
let repository: TemporaryRepository;
let officeData: OfficeDataDirectory;
let git: CommandLineGit;
let worktrees: Worktrees;
let taskBases: TaskBasesForTests;
let states: GitStates;
let project: Project;
const projectsById = new Map<string, Project>();
let taskCount = 0;

beforeAll(async () => {
  repository = await createTemporaryRepository();
  gitIn(repository.path, "fetch", "--quiet", "origin");
  gitIn(repository.path, "branch", "--quiet", "--set-upstream-to=origin/main", "main");
  officeData = new OfficeDataDirectory(join(repository.folder, "office-data"));
  git = new CommandLineGit(
    new RepositoryLocks(),
    officeIdentityForTests(),
    externalCallsForTests(),
  );
  const commands = new ProjectCommandRunner(new ShellCommandRunner());
  const runEnvironments = new ScriptedTaskRunEnvironments(new ShellCommandRunner());
  taskBases = new TaskBasesForTests(git);
  worktrees = new Worktrees(
    git,
    commands,
    taskCommandsOver(commands, git, runEnvironments.registry()),
    officeData,
    taskBases,
  );
  project = aProject({ id: "git-states", path: repository.path, installCommand: "" });
  projectsById.set(project.id, project);
  const projects = {
    read: (id: string) => {
      const found = projectsById.get(id);
      return found ? Promise.resolve(found) : Promise.reject(new ProjectNotFound(id));
    },
  } as unknown as ProjectService;
  states = new GitStates(projects, git, worktrees, commands, taskBases, officeData);
});

afterAll(async () => {
  await repository.remove();
});

function aTaskId(): string {
  taskCount += 1;
  return `task-${taskCount}`;
}

/** Commits everything in `folder` with `subject`, and returns the commit. */
function commitIn(folder: string, file: string, subject: string): Promise<string> {
  return writeFile(join(folder, file), `${subject}\n`).then(() => {
    gitIn(folder, "add", "--", file);
    gitIn(folder, "commit", "--quiet", "--message", subject);
    return gitIn(folder, "rev-parse", "HEAD");
  });
}

/** Every ref and the repository's own checkout's status, to tell a read changed nothing. */
function snapshot(...folders: string[]): string {
  return [
    gitIn(repository.path, "for-each-ref", "--format=%(refname) %(objectname)"),
    ...folders.map((folder) => gitIn(folder, "status", "--porcelain=v1", "--untracked-files=all")),
  ].join("\n--\n");
}

describe("GitStates.ofTask", REAL_GIT_TEST, () => {
  it("tells a Task's branch against its remote copy and its Target branch, fetched when asked", async () => {
    const taskId = aTaskId();
    const branch = `office/${taskId}`;
    const { path } = await worktrees.open(project, taskId);
    await commitIn(path, "one.txt", "One");
    const pushed = await commitIn(path, "two.txt", "Two");
    gitIn(path, "push", "--quiet", "origin", branch);
    const head = await commitIn(path, "three.txt", "Three");
    const movedMain = await commitOnOrigin(repository, "main", `moved-${taskId}.txt`);

    const unfetched = await states.ofTask(project.id, taskId, { fetch: false });
    const fetched = await states.ofTask(project.id, taskId, { fetch: true });

    expect(unfetched.branch.target).toMatchObject({ behind: 0 });
    expect(gitIn(repository.path, "rev-parse", "refs/remotes/origin/main")).toBe(movedMain);
    expect(fetched).toMatchObject({ lockHeld: false, fetchProblem: null });
    expect(fetched.branch).toEqual({
      name: branch,
      local: head,
      remote: { name: `origin/${branch}`, commit: pushed },
      toRemote: { ahead: 1, behind: 0 },
      target: {
        name: "main",
        commit: movedMain,
        ahead: 3,
        behind: 1,
        aheadSubjects: ["Three", "Two", "One"],
      },
      checkedOutIn: { folder: await realpath(path), kind: "task-worktree", taskId },
    });
    expect(fetched.worktree).toEqual({
      folder: path,
      head: { commit: head, branch },
      uncommitted: { paths: [], count: 0 },
    });
  });

  it("names at most 5 subjects of what the branch has its Target branch lacks, newest first", async () => {
    const taskId = aTaskId();
    const { path } = await worktrees.open(project, taskId);
    for (const n of [1, 2, 3, 4, 5, 6]) await commitIn(path, `file-${n}.txt`, `Commit ${n}`);

    const read = await states.ofTask(project.id, taskId, { fetch: false });

    expect(read.branch.target).toMatchObject({
      ahead: 6,
      aheadSubjects: ["Commit 6", "Commit 5", "Commit 4", "Commit 3", "Commit 2"],
    });
  });

  it("compares against the Task's chosen Target branch", async () => {
    const taskId = aTaskId();
    gitIn(repository.path, "branch", "--quiet", "release", "main");
    const release = await (async () => {
      const folder = join(repository.folder, "release-checkout");
      gitIn(repository.path, "worktree", "add", "--quiet", folder, "release");
      const commit = await commitIn(folder, "release.txt", "Release");
      gitIn(repository.path, "worktree", "remove", folder);
      return commit;
    })();
    taskBases.chosenBranches.set(taskId, "release");
    await worktrees.open(project, taskId);

    const read = await states.ofTask(project.id, taskId, { fetch: false });

    expect(read.branch.target).toMatchObject({ name: "release", commit: release, ahead: 0 });
  });

  it("lists staged, changed and untracked paths, leaving ignored ones out", async () => {
    const taskId = aTaskId();
    const { path } = await worktrees.open(project, taskId);
    // Its content is its subject: `dependencies/`.
    await commitIn(path, ".gitignore", "dependencies/");
    await writeFile(join(path, "src", "index.ts"), "export const changed = 1;\n");
    await writeFile(join(path, "staged.txt"), "staged\n");
    gitIn(path, "add", "staged.txt");
    await mkdir(join(path, "new", "deeper"), { recursive: true });
    await writeFile(join(path, "new", "deeper", "untracked.txt"), "untracked\n");
    await mkdir(join(path, "dependencies"));
    await writeFile(join(path, "dependencies", "ignored.js"), "ignored\n");

    const read = await states.ofTask(project.id, taskId, { fetch: false });
    const line = await states.worktreeLineOf(project.id, taskId);

    expect((read.worktree?.uncommitted.paths ?? []).toSorted()).toEqual([
      "new/deeper/untracked.txt",
      "src/index.ts",
      "staged.txt",
    ]);
    expect(read.worktree?.uncommitted.count).toBe(3);
    expect(line).toMatchObject({ folder: path, uncommittedCount: 3 });
  });

  it("lists at most 500 uncommitted paths and counts them all", async () => {
    const taskId = aTaskId();
    const { path } = await worktrees.open(project, taskId);
    await mkdir(join(path, "many"));
    await Promise.all(
      Array.from({ length: 501 }, (_, n) => writeFile(join(path, "many", `${n}.txt`), "x")),
    );

    const read = await states.ofTask(project.id, taskId, { fetch: false });

    expect(read.worktree?.uncommitted.paths).toHaveLength(500);
    expect(read.worktree?.uncommitted.count).toBe(501);
    await expect(states.worktreeLineOf(project.id, taskId)).resolves.toMatchObject({
      uncommittedCount: 501,
    });
  });

  it("answers a Task with no worktree and no branch yet", async () => {
    const taskId = aTaskId();

    const read = await states.ofTask(project.id, taskId, { fetch: false });

    expect(read).toEqual({
      lockHeld: false,
      fetchProblem: null,
      branch: {
        name: `office/${taskId}`,
        local: null,
        remote: null,
        toRemote: null,
        target: null,
        checkedOutIn: null,
      },
      worktree: null,
      keptRefs: [],
    });
    await expect(states.worktreeLineOf(project.id, taskId)).resolves.toBeNull();
  });

  it("lists the refs kept for the Task, by kind, and none of another Task's", async () => {
    const taskId = aTaskId();
    const main = gitIn(repository.path, "rev-parse", "main");
    gitIn(repository.path, "update-ref", `refs/office/landed/${taskId}`, main);
    gitIn(repository.path, "update-ref", `refs/office/started-over/${taskId}/1`, main);
    gitIn(repository.path, "update-ref", `refs/office/landed/${taskId}0`, main);

    const read = await states.ofTask(project.id, taskId, { fetch: false });

    expect(read.keptRefs).toEqual([
      { ref: `refs/office/landed/${taskId}`, kind: "landed", commit: main },
      { ref: `refs/office/started-over/${taskId}/1`, kind: "started-over", commit: main },
    ]);
  });

  it("tells the lock held while work holds the repository, and reads all the same", async () => {
    const taskId = aTaskId();
    await worktrees.open(project, taskId);

    const inside = await git.exclusively(project.path, () =>
      states.ofTask(project.id, taskId, { fetch: true }),
    );
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    const holding = git.exclusively(project.path, () => released);
    const whileHeld = await states.ofTask(project.id, taskId, { fetch: false });
    release();
    await holding;
    const after = await states.ofTask(project.id, taskId, { fetch: false });

    expect(inside).toMatchObject({ lockHeld: true, fetchProblem: null });
    expect(inside.worktree).not.toBeNull();
    expect(whileHeld.lockHeld).toBe(true);
    expect(after.lockHeld).toBe(false);
  });

  it("changes no ref and no file when it doesn't fetch", async () => {
    const taskId = aTaskId();
    const { path } = await worktrees.open(project, taskId);
    await writeFile(join(path, "unsaved.txt"), "unsaved\n");
    const before = snapshot(repository.path, path);

    await states.ofTask(project.id, taskId, { fetch: false });
    await states.ofProject(project.id, { fetch: false });
    await states.ofBranch(project.id, `office/${taskId}`, { fetch: false });

    expect(snapshot(repository.path, path)).toBe(before);
  });

  it("refuses a Project it doesn't know", async () => {
    await expect(states.ofTask("no-such-project", aTaskId(), { fetch: false })).rejects.toThrow(
      ProjectNotFound,
    );
  });
});

describe("GitStates fetching", REAL_GIT_TEST, () => {
  it("gives git's words when the fetch fails and answers the rest", async () => {
    gitIn(repository.path, "branch", "--quiet", "broken-base", "main");
    gitIn(repository.path, "remote", "add", "broken", join(repository.folder, "no-such-remote"));
    gitIn(repository.path, "config", "branch.broken-base.remote", "broken");
    gitIn(repository.path, "config", "branch.broken-base.merge", "refs/heads/broken-base");
    const broken = { ...project, id: "broken-remote", baseBranch: "broken-base" };
    projectsById.set(broken.id, broken);

    const read = await states.ofProject(broken.id, { fetch: true });

    expect(read.fetchProblem).toMatch(/no-such-remote|does not appear|not a git repository/i);
    expect(read.baseBranch).toMatchObject({
      name: "broken-base",
      local: gitIn(repository.path, "rev-parse", "broken-base"),
      remote: null,
      target: null,
    });
  });
});

describe("GitStates.ofBranch", REAL_GIT_TEST, () => {
  it("tells an Initiative's branch against the base branch and where it is checked out", async () => {
    const branch = "initiative/git-states";
    gitIn(repository.path, "branch", "--quiet", branch, "origin/main");
    const folder = join(officeData.folder("initiative-bases"), "git-states", project.id);
    await mkdir(join(folder, ".."), { recursive: true });
    gitIn(repository.path, "worktree", "add", "--quiet", folder, branch);
    const commit = await commitIn(folder, "initiative.txt", "Initiative work");

    const read = await states.ofBranch(project.id, branch, { fetch: false });

    expect(read.branch).toMatchObject({
      name: branch,
      local: commit,
      remote: null,
      toRemote: null,
      target: {
        name: "main",
        commit: gitIn(repository.path, "rev-parse", "origin/main"),
        ahead: 1,
        behind: 0,
        aheadSubjects: ["Initiative work"],
      },
      checkedOutIn: { folder: await realpath(folder), kind: "initiative-base-checkout" },
    });
    gitIn(repository.path, "worktree", "remove", "--force", folder);
  });
});

describe("GitStates.ofProject", REAL_GIT_TEST, () => {
  it("names each worktree by what it is and the Project's own checkout apart", async () => {
    const taskId = aTaskId();
    const task = await worktrees.open(project, taskId);
    const throwaway = await worktrees.addThrowaway(project, project.environment);
    const detached = async (folder: string): Promise<string> => {
      await mkdir(join(folder, ".."), { recursive: true });
      gitIn(repository.path, "worktree", "add", "--quiet", "--detach", folder, "main");
      return realpath(folder);
    };
    const base = await detached(join(officeData.folder("bases"), project.id));
    const testInstance = await detached(join(officeData.folder("test-instances"), "instance-1"));
    const actionRun = await detached(join(officeData.folder("action-runs"), "run-1"));
    const experiment = await detached(join(officeData.experimentWorktrees(), "experiment-1"));
    const elsewhere = await detached(join(repository.folder, "elsewhere"));
    await writeFile(join(elsewhere, "unsaved.txt"), "unsaved\n");
    await writeFile(join(repository.path, "own-unsaved.txt"), "unsaved\n");

    const read = await states.ofProject(project.id, { fetch: false });

    expect(read.baseBranch).toMatchObject({
      name: "main",
      target: null,
      checkedOutIn: { folder: await realpath(repository.path), kind: "own-checkout" },
    });
    expect(read.ownCheckout).toEqual({
      folder: await realpath(repository.path),
      kind: "own-checkout",
      head: { commit: gitIn(repository.path, "rev-parse", "main"), branch: "main" },
      uncommitted: { paths: ["own-unsaved.txt"], count: 1 },
    });
    const places = read.worktrees.map(({ place }) => place);
    expect(places).not.toContainEqual(expect.objectContaining({ kind: "own-checkout" }));
    expect(places).toEqual(
      expect.arrayContaining([
        { folder: await realpath(task.path), kind: "task-worktree", taskId },
        { folder: await realpath(throwaway.path), kind: "throwaway", taskId: null },
        { folder: base, kind: "base-checkout", taskId: null },
        { folder: testInstance, kind: "test-instance-checkout", taskId: null },
        { folder: actionRun, kind: "action-run-checkout", taskId: null },
        { folder: experiment, kind: "experiment-worktree", taskId: null },
        { folder: elsewhere, kind: "elsewhere", taskId: null },
      ]),
    );
    expect(read.worktrees.find(({ folder }) => folder === elsewhere)).toMatchObject({
      head: { commit: gitIn(repository.path, "rev-parse", "main"), branch: null },
      uncommittedCount: 1,
    });
    expect(read.worktrees.find(({ place }) => place.taskId === taskId)?.head.branch).toBe(
      `office/${taskId}`,
    );
    for (const folder of [base, testInstance, actionRun, experiment, elsewhere]) {
      gitIn(repository.path, "worktree", "remove", "--force", folder);
    }
    await worktrees.removeThrowaway(project, throwaway.path, project.environment);
  });

  it("names The Office's own clone in its repositories folder", async () => {
    const clonePath = join(officeData.folder("repositories"), "host", "owner", "repository");
    await mkdir(join(clonePath, ".."), { recursive: true });
    gitIn(repository.folder, "clone", "--quiet", repository.originPath, clonePath);
    const clone = aProject({ id: "office-clone", path: clonePath, installCommand: "" });
    projectsById.set(clone.id, clone);

    const read = await states.ofProject(clone.id, { fetch: false });

    expect(read.ownCheckout).toMatchObject({
      folder: await realpath(clonePath),
      kind: "office-clone",
      uncommitted: { paths: [], count: 0 },
    });
    expect(read.baseBranch.checkedOutIn).toEqual({
      folder: await realpath(clonePath),
      kind: "office-clone",
      taskId: null,
    });
    expect(read.baseBranch.remote).toMatchObject({ name: "origin/main" });
    expect(read.worktrees).toEqual([]);
  });
});
