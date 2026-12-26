import { access, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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
import { ProjectRepository } from "../ports/project-repository.js";
import { worktreesOnATemporaryRepository } from "../worktrees.fixtures.js";
import { ExperimentWorktrees, type ExperimentInProject } from "./experiment-worktrees.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import type { ScriptedTaskRunEnvironments } from "./task-run-environments.fixtures.js";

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
let experiments: ExperimentWorktrees;
let experiment: ExperimentInProject;
let folder: string;

beforeAll(async () => {
  const made = await worktreesOnATemporaryRepository();
  ({ repository, runEnvironments } = made);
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
  experiments = new ExperimentWorktrees(
    projects,
    made.worktrees,
    new CommandLineGit(new RepositoryLocks(), officeIdentityForTests(), externalCallsForTests()),
    new ProjectCommandRunner(new ShellCommandRunner()),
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
