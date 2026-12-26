import { access } from "node:fs/promises";
import { join } from "node:path";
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
