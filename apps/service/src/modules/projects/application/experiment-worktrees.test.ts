import { access, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { externalCallsForTests } from "../../../platform/external-calls/external-calls.fixtures.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { officeIdentityForTests } from "../../office-identity/index.fixtures.js";
import { CommandLineGit } from "../adapters/git/command-line-git.js";
import { RepositoryLocks } from "../adapters/git/repository-locks.js";
import {
  commitOnOrigin,
  gitIn,
  REAL_GIT_TEST,
  type TemporaryRepository,
} from "../adapters/git/temporary-repository.fixtures.js";
import { ShellCommandRunner } from "../adapters/shell/shell-command-runner.js";
import type { Project } from "../domain/project.js";
import { GitCommandFailed } from "../ports/git.js";
import { ProjectRepository } from "../ports/project-repository.js";
import { worktreesOnATemporaryRepository } from "../worktrees.fixtures.js";
import { BranchUpdates } from "./branch-updates.js";
import { ExperimentWorktrees, type ExperimentInProject } from "./experiment-worktrees.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import type { ScriptedTaskRunEnvironments } from "./task-run-environments.fixtures.js";
import type { Worktrees } from "./worktrees.js";

const SECRET = "s3cret-token";
const PRINT = `node -e "console.log('score: 12.5', process.env.TOKEN); console.error(process.cwd())"`;

class OneProject extends ProjectRepository {
  project!: Project;

  find(): Promise<Project | undefined> {
    return Promise.resolve(this.project);
  }

  add = notUsed;
  list = notUsed;
  update = notUsed;
}

function notUsed(): never {
  throw new Error("Not used by Experiments' worktrees.");
}

const projects = new OneProject();
let project: Project;
let repository: TemporaryRepository;
let runEnvironments: ScriptedTaskRunEnvironments;
let git: CommandLineGit;
let experiments: ExperimentWorktrees;
let worktrees: Worktrees;
let branchUpdates: BranchUpdates;
let experiment: ExperimentInProject;
let folder: string;

beforeAll(async () => {
  const made = await worktreesOnATemporaryRepository();
  ({ repository, runEnvironments, worktrees } = made);
  project = {
    ...made.project,
    runEnvironment: "off",
    environment: {
      set: [{ name: "TOKEN", value: SECRET, secret: true }],
      unset: [],
      prependPath: [],
    },
  };
  const officeData = new OfficeDataDirectory(join(repository.folder, "office-data"));
  experiment = {
    id: "3c1f0e2d-5b4a-4c6d-8e7f-9a0b1c2d3e4f",
    projectId: project.id,
    title: "Faster unit tests",
  };
  folder = join(officeData.folder("worktrees"), "experiments", experiment.id);
  git = new CommandLineGit(
    new RepositoryLocks(),
    officeIdentityForTests(),
    externalCallsForTests(),
  );
  const commands = new ProjectCommandRunner(new ShellCommandRunner());
  branchUpdates = new BranchUpdates(git, commands, worktrees);
  experiments = new ExperimentWorktrees(
    projects,
    made.worktrees,
    git,
    commands,
    runEnvironments.registry(),
    officeData,
  );
}, REAL_GIT_TEST.timeout);

beforeEach(() => {
  projects.project = project;
});

afterAll(async () => {
  await repository.remove();
});

describe("An Experiment's worktree (spec §5.5)", REAL_GIT_TEST, () => {
  it("is made anew at the freshly fetched base branch, at no branch, and removed", async () => {
    await experiments.openAtBase(experiment);
    const tip = await commitOnOrigin(repository, "main", "newer.txt");

    await expect(experiments.openAtBase(experiment)).resolves.toBe(tip);

    expect(gitIn(folder, "rev-parse", "HEAD").trim()).toBe(tip);
    expect(gitIn(folder, "branch", "--show-current").trim()).toBe("");
    await experiments.remove(experiment);
    await experiments.remove(experiment);
    await expect(access(folder)).rejects.toMatchObject({ code: "ENOENT" });
    expect(runEnvironments.removals).toContain(experiment.id);
  });

  it("is removed even when its run environment can't be", async () => {
    await experiments.openAtBase(experiment);
    runEnvironments.removalFailure = new Error("The container runtime doesn't answer.");
    await expect(experiments.remove(experiment)).rejects.toThrow("doesn't answer");
    runEnvironments.removalFailure = undefined;
    await expect(access(folder)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("runs a command in it on this computer, its output whole with the Secret variables masked", async () => {
    await experiments.openAtBase(experiment);

    const end = await experiments.run(experiment, { commandLine: PRINT, timeoutMs: 30_000 });

    expect(end).toMatchObject({ outcome: "passed", exitCode: 0 });
    expect(end.output).toContain("score: 12.5 [secret TOKEN]");
    expect(end.output).toContain(experiment.id);
    expect(runEnvironments.runs).toEqual([]);
  });

  it("runs it in a run environment of its own while the Project's Run environment is On", async () => {
    projects.project = { ...project, runEnvironment: "on" };
    await experiments.openAtBase(experiment);

    const end = await experiments.run(experiment, { commandLine: PRINT, timeoutMs: 30_000 });

    expect(end.output).toContain("score: 12.5 [secret TOKEN]");
    expect(runEnvironments.runs.at(-1)?.task).toMatchObject({
      taskId: experiment.id,
      experimentTitle: experiment.title,
      worktree: folder,
      stageRunsFolder: undefined,
    });
  });
});

const write = async (file: string, content: string) => {
  await mkdir(dirname(join(folder, file)), { recursive: true });
  await writeFile(join(folder, file), content);
};
const record = (name: string, parent: string) =>
  experiments.recordVersion(experiment, { name, parent, message: `Try ${name}` });
const refOf = (name: string) => `refs/office/experiments/${experiment.id}/${name}`;
const gone = (file: string) =>
  expect(access(join(folder, file))).rejects.toMatchObject({ code: "ENOENT" });
const text = (file: string) => readFile(join(folder, file), "utf8");

/** A worktree whose base version ignores `deps/` and `*.log`, with an install made in it. */
const installed = async () => {
  const tip = await experiments.openAtBase(experiment);
  await write(".gitignore", "deps/\n*.log\n");
  const base = await record("start", tip);
  await write("deps/a/index.js", "installed\n");
  await write("deps/b.js", "installed\n");
  await experiments.rememberInstall(experiment);
  return base;
};

describe("An Experiment's versions (spec §5.5)", REAL_GIT_TEST, () => {
  it("records everything changed as one commit on the parent, though HEAD moved", async () => {
    const tip = await experiments.openAtBase(experiment);
    await write("committed.txt", "by a command\n");
    gitIn(folder, "add", ".");
    gitIn(folder, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "--quiet", "-m", "Moved");
    await write("src/index.ts", "changed\n");
    await write(".gitignore", "*.log\n");
    await write("out.log", "ignored\n");

    const version = await record("1", tip);

    expect(gitIn(folder, "rev-parse", "HEAD")).toBe(version);
    expect(gitIn(repository.path, "rev-parse", refOf("1"))).toBe(version);
    expect(gitIn(repository.path, "rev-parse", `${version}^@`)).toBe(tip);
    expect(gitIn(repository.path, "log", "-1", "--format=%s", version)).toBe("Try 1");
    await expect(experiments.changedPaths(experiment, tip, version)).resolves.toEqual([
      ".gitignore",
      "committed.txt",
      "src/index.ts",
    ]);
    expect(gitIn(folder, "status", "--porcelain")).toBe("");
    expect(await text("out.log")).toBe("ignored\n");
  });

  it("answers the parent when nothing changed, and points the ref at it, over an old one", async () => {
    const tip = await experiments.openAtBase(experiment);
    await write("new.txt", "new\n");
    await record("2", tip);
    await experiments.setTo(experiment, tip);

    await expect(record("2", tip)).resolves.toBe(tip);

    expect(gitIn(repository.path, "rev-parse", refOf("2"))).toBe(tip);
  });

  it("names both paths of a rename, and odd names as they are", async () => {
    const tip = await experiments.openAtBase(experiment);
    await rename(join(folder, "src", "index.ts"), join(folder, "src", "main.ts"));
    await write('odd "näme"\tfile.txt', "odd\n");

    const version = await record("3", tip);

    await expect(experiments.changedPaths(experiment, tip, version)).resolves.toEqual([
      'odd "näme"\tfile.txt',
      "src/index.ts",
      "src/main.ts",
    ]);
  });

  it("is set back to a version, what the install made kept and what came since removed", async () => {
    const base = await installed();
    await write("src/index.ts", "tried\n");
    const tried = await record("4", base);
    await write("src/index.ts", "written by the command\n");
    await write("untracked.txt", "x\n");
    await write("run.log", "x\n");
    await write("deps/cache/new.bin", "x\n");
    await mkdir(join(folder, "empty"));
    gitIn(folder, "init", "--quiet", "nested");
    gitIn(folder, "init", "--quiet", "deps/clone");

    await expect(experiments.setTo(experiment, tried)).resolves.toEqual({ installStands: true });

    expect(await text("src/index.ts")).toBe("tried\n");
    expect(await text("deps/a/index.js")).toBe("installed\n");
    for (const file of [
      "untracked.txt",
      "run.log",
      "deps/cache",
      "empty",
      "nested",
      "deps/clone",
    ]) {
      await gone(file);
    }
    await experiments.setTo(experiment, base);
    expect(await text("src/index.ts")).toBe("export {};\n");
  });

  it.each([
    ["changed", () => write("deps/b.js", "changed by the command\n")],
    ["removed", () => rm(join(folder, "deps", "b.js"))],
  ])("says the install is gone once a file it made was %s", async (_how, touch) => {
    const base = await installed();
    await touch();

    await expect(experiments.setTo(experiment, base)).resolves.toEqual({ installStands: false });

    await gone("deps");
  });

  it.each([
    ["left a file git doesn't ignore", () => write("generated/client.ts", "generated\n")],
    ["changed a tracked file", () => write("src/index.ts", "by the install\n")],
  ])("says the install doesn't stand when it %s", async (_how, install) => {
    const base = await installed();
    await install();
    await experiments.rememberInstall(experiment);

    await expect(experiments.setTo(experiment, base)).resolves.toEqual({ installStands: false });

    await gone("deps");
    expect(gitIn(folder, "status", "--porcelain")).toBe("");
  });

  describe("with files a scoring cut off with The Office left to another user", () => {
    const refused = new GitCommandFailed(["clean"], 1, "failed to remove out: Permission denied");
    let handBacks: number;

    beforeEach(() => {
      handBacks = runEnvironments.runs.length;
      return () => {
        vi.restoreAllMocks();
        runEnvironments.refusal = undefined;
      };
    });
    const handedBack = () => runEnvironments.runs.slice(handBacks);

    it("is set to a version once its run environment handed them back", async () => {
      const base = await installed();
      projects.project = { ...project, runEnvironment: "on" };
      await experiments.setTo(experiment, base);
      expect(handedBack()).toEqual([]);
      await write("out/score.txt", "x\n");
      vi.spyOn(git, "clean").mockRejectedValueOnce(refused);

      await experiments.setTo(experiment, base);

      expect(handedBack()).toMatchObject([{ task: { taskId: experiment.id, worktree: folder } }]);
      await gone("out");
    });

    it("is made anew at the base branch once they were handed back", async () => {
      await installed();
      projects.project = { ...project, runEnvironment: "on" };
      vi.spyOn(git, "clean").mockRejectedValueOnce(refused);

      const tip = await experiments.openAtBase(experiment);

      expect(handedBack()).toHaveLength(1);
      expect(gitIn(folder, "rev-parse", "HEAD")).toBe(tip);
    });

    it("says why it couldn't be set when they aren't handed back", async () => {
      const base = await installed();
      vi.spyOn(git, "clean").mockRejectedValue(refused);

      await expect(experiments.setTo(experiment, base)).rejects.toBe(refused);
      expect(handedBack()).toEqual([]);

      projects.project = { ...project, runEnvironment: "on" };
      runEnvironments.refusal = "The run environment couldn't start.";
      await expect(experiments.setTo(experiment, base)).rejects.toBe(refused);
    });
  });

  it("says the install is gone when none is remembered, as for a worktree made anew", async () => {
    const base = await installed();
    await experiments.remove(experiment);
    await expect(experiments.isOpen(experiment)).resolves.toBe(false);

    await experiments.openAt(experiment, base);

    await expect(experiments.isOpen(experiment)).resolves.toBe(true);
    expect(await experiments.sessionPlaceOf(experiment)).toMatchObject({ folder });
    expect(gitIn(folder, "rev-parse", "HEAD")).toBe(base);
    expect(gitIn(folder, "branch", "--show-current")).toBe("");
    await write("deps/a/index.js", "left over\n");
    await expect(experiments.setTo(experiment, base)).resolves.toEqual({ installStands: false });
    await gone("deps");
  });

  it("tells what changed after the worktree is gone, until the versions are removed", async () => {
    const tip = await experiments.openAtBase(experiment);
    await write("src/index.ts", "tried\n");
    const version = await record("5", tip);
    await experiments.remove(experiment);

    const changes = await experiments.changesBetween(experiment, tip, version);

    expect(changes.files).toEqual([
      {
        path: "src/index.ts",
        previousPath: undefined,
        lines: { added: 1, removed: 1 },
        deleted: false,
      },
    ]);
    expect(changes.diff).toContain("+tried");
    await experiments.removeVersions(experiment);
    expect(gitIn(repository.path, "for-each-ref", "refs/office/experiments")).toBe("");
  });
});

/** Two tries kept on the base branch's tip, the second on the first. */
async function twoTries(file: string): Promise<{ startedFrom: string; commit: string }> {
  const startedFrom = await experiments.openAtBase(experiment);
  await writeFile(join(folder, file), "first\n");
  const first = await experiments.recordVersion(experiment, {
    name: "1",
    parent: startedFrom,
    message: "Try 1",
  });
  await writeFile(join(folder, `second-${file}`), "second\n");
  const commit = await experiments.recordVersion(experiment, {
    name: "2",
    parent: first,
    message: "Try 2",
  });
  return { startedFrom, commit };
}

describe("A Task's branch that starts with a try's change (spec §2.21)", REAL_GIT_TEST, () => {
  const message = "Skip the slow test";

  it("holds everything up to the try as one commit, the moved base merged in, and again when reset", async () => {
    const taskId = "try-fits";
    const version = await twoTries("fits.txt");
    await experiments.keepAsStartingChange(experiment, version, { taskId, message });
    await experiments.removeVersions(experiment);
    const tip = await commitOnOrigin(repository, "main", "moved-on.txt");

    await expect(experiments.fitOnBase(experiment, version)).resolves.toEqual({
      baseBranch: "main",
      newCommits: 1,
      conflictedFiles: [],
    });
    const { path } = await worktrees.open(project, taskId);

    const change = gitIn(path, "rev-parse", "HEAD^1").trim();
    expect(gitIn(path, "rev-parse", "HEAD^2").trim()).toBe(tip);
    expect(gitIn(path, "rev-parse", `${change}^`).trim()).toBe(version.startedFrom);
    expect(gitIn(path, "log", "-1", "--format=%s", change).trim()).toBe(message);
    expect(await readFile(join(path, "fits.txt"), "utf8")).toBe("first\n");
    expect(await readFile(join(path, "second-fits.txt"), "utf8")).toBe("second\n");
    await expect(access(join(path, "moved-on.txt"))).resolves.toBeUndefined();

    await writeFile(join(path, "fits.txt"), "worked on\n");
    await worktrees.commit(project, taskId, "Work");
    await branchUpdates.resetToBase(project, taskId, `refs/office/started-over/${taskId}/1`);

    expect(gitIn(path, "rev-parse", "HEAD^1").trim()).toBe(change);
    expect(await readFile(join(path, "fits.txt"), "utf8")).toBe("first\n");
  });

  it("starts at the change alone when it no longer fits, the conflict left to its first Stage", async () => {
    const taskId = "try-conflicts";
    const version = await twoTries("clash.txt");
    await experiments.keepAsStartingChange(experiment, version, { taskId, message });
    await commitOnOrigin(repository, "main", "clash.txt");

    await expect(experiments.fitOnBase(experiment, version)).resolves.toMatchObject({
      newCommits: 1,
      conflictedFiles: ["clash.txt"],
    });
    const { path } = await worktrees.open(project, taskId);

    expect(gitIn(path, "rev-parse", "HEAD^").trim()).toBe(version.startedFrom);
    await expect(branchUpdates.update(project, taskId, "give-back")).resolves.toMatchObject({
      kind: "conflicted",
      conflictedFiles: ["clash.txt"],
    });
  });

  it("starts at the base branch once the change was dropped", async () => {
    const taskId = "try-dropped";
    const version = await twoTries("dropped.txt");
    await experiments.keepAsStartingChange(experiment, version, { taskId, message });
    await experiments.dropStartingChange(experiment, taskId);

    const { path } = await worktrees.open(project, taskId);

    expect(gitIn(path, "rev-parse", "HEAD").trim()).toBe(version.startedFrom);
  });
});
