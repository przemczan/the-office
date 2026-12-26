import fs, { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { basename, join } from "node:path";
import { Logger } from "@nestjs/common";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { externalCallsForTests } from "../../../platform/external-calls/external-calls.fixtures.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { officeIdentityForTests } from "../../office-identity/index.fixtures.js";
import { CommandLineGit } from "../adapters/git/command-line-git.js";
import { RepositoryLocks } from "../adapters/git/repository-locks.js";
import {
  gitIn,
  REAL_GIT_TEST,
  type TemporaryRepository,
} from "../adapters/git/temporary-repository.fixtures.js";
import { ShellCommandRunner } from "../adapters/shell/shell-command-runner.js";
import type { Project } from "../domain/project.js";
import { ProjectRepository } from "../ports/project-repository.js";
import { worktreesOnATemporaryRepository } from "../worktrees.fixtures.js";
import { FinalCheckCheckouts, type FinalCheckRun } from "./final-check-checkouts.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import { TaskBasesForTests } from "./task-bases.fixtures.js";
import type { ScriptedTaskRunEnvironments } from "./task-run-environments.fixtures.js";

const PRINT = `node -e "console.log('data:', process.env.OFFICE_FINAL_CHECK_DATA, process.env.TOKEN)"`;
const READ = `node -e "console.log(require('fs').readFileSync(process.env.OFFICE_FINAL_CHECK_DATA + '/prices.csv', 'utf8'))"`;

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
  throw new Error("Not used by final checks' checkouts.");
}

const projects = new OneProject();
let project: Project;
let repository: TemporaryRepository;
let runEnvironments: ScriptedTaskRunEnvironments;
let checkouts: FinalCheckCheckouts;
let run: FinalCheckRun;
let checkout: string;
let data: string;
let commit: string;

beforeAll(async () => {
  const made = await worktreesOnATemporaryRepository();
  ({ repository, runEnvironments } = made);
  project = {
    ...made.project,
    environment: {
      set: [{ name: "TOKEN", value: "s3cret-token", secret: true }],
      unset: [],
      prependPath: [],
    },
  };
  data = join(repository.folder, "held-back");
  await mkdir(data);
  await writeFile(join(data, "prices.csv"), "2031;12.5");
  commit = gitIn(repository.path, "rev-parse", "HEAD").trim();
  const git = new CommandLineGit(
    new RepositoryLocks(),
    officeIdentityForTests(),
    externalCallsForTests(),
  );
  checkouts = new FinalCheckCheckouts(
    projects,
    new TaskBasesForTests(git),
    git,
    new ProjectCommandRunner(new ShellCommandRunner()),
    runEnvironments.registry(),
    new OfficeDataDirectory(join(repository.folder, "office-data")),
  );
  run = {
    id: "3c1f0e2d-5b4a-4c6d-8e7f-9a0b1c2d3e4f",
    projectId: project.id,
    experimentTitle: "Faster unit tests",
    dataFolder: data,
  };
  checkout = join(checkouts.folder, run.id);
}, REAL_GIT_TEST.timeout);

afterEach(() => checkouts.remove(run));

afterAll(async () => {
  await repository.remove();
});

const command = (commandLine: string, readsData = true) => ({
  commandLine,
  readsData,
  timeoutMs: 30_000,
});

describe("A final check's checkout (spec §2.21)", REAL_GIT_TEST, () => {
  it("runs on this computer in the version's files alone, told of the data only when it reads it", async () => {
    projects.project = { ...project, runEnvironment: "off" };
    await checkouts.open(run, commit);

    expect(await readdir(checkout)).not.toContain(".git");
    const before = await checkouts.run(run, command(PRINT, false));
    const end = await checkouts.run(run, command(PRINT));

    expect(before.output).toContain("data: undefined [secret TOKEN]");
    expect(end).toMatchObject({ outcome: "passed", exitCode: 0 });
    expect(end.output).toContain(`data: ${data} [secret TOKEN]`);
  });

  it("runs in a run environment of its own that has the data mounted under another name", async () => {
    projects.project = { ...project, runEnvironment: "on" };
    await checkouts.open(run, commit);

    const end = await checkouts.run(run, command(READ));

    expect(end.output).toContain("2031;12.5");
    const { task, command: given } = runEnvironments.runs.at(-1) ?? {};
    expect(task).toMatchObject({
      taskId: run.id,
      worktree: checkout,
      repositoryGitFolder: undefined,
      readOnlyFolder: `${checkout}.data`,
    });
    // Its compose file and its output's place are readable elsewhere than in the refused folder.
    expect(JSON.stringify(task)).not.toContain(data);
    expect(given?.outputFile).toBe(`${checkout}.log`);
  });

  it("is removed with its run environment and its output, the data left as it is", async () => {
    projects.project = { ...project, runEnvironment: "on" };
    await checkouts.open(run, commit);
    await checkouts.run(run, command(READ));

    await checkouts.remove(run);

    expect(await readdir(checkouts.folder)).toEqual([]);
    expect(runEnvironments.removals).toContain(run.id);
    await expect(readFile(join(data, "prices.csv"), "utf8")).resolves.toBe("2031;12.5");
  });

  it("leaves nothing after a sweep but the data", async () => {
    projects.project = { ...project, runEnvironment: "off" };
    await checkouts.open(run, commit);

    await checkouts.sweep();

    expect(await readdir(checkouts.folder)).toEqual([]);
    await expect(readFile(join(data, "prices.csv"), "utf8")).resolves.toBe("2031;12.5");
  });

  it("leaves what a sweep can't remove, telling no more than that, and runs all the same", async () => {
    projects.project = { ...project, runEnvironment: "off" };
    const stuck = join(checkouts.folder, "7d2a1b3c-5b4a-4c6d-8e7f-9a0b1c2d3e4f");
    await mkdir(stuck, { recursive: true });
    await writeFile(`${stuck}.log`, "score: 3");
    const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    // As root's own files are to The Office's user, whoever runs the tests.
    const { rm: remove } = fs;
    const refusing = vi
      .spyOn(fs, "rm")
      .mockImplementation((path, options) =>
        path === stuck
          ? Promise.reject(new Error(`EACCES: permission denied, unlink '${stuck}/score.txt'`))
          : remove(path, options),
      );
    // The modules under test import `rm` by its name.
    syncBuiltinESMExports();
    try {
      await checkouts.sweep();
    } finally {
      refusing.mockRestore();
      syncBuiltinESMExports();
    }

    expect(await readdir(checkouts.folder)).toEqual([basename(stuck)]);
    expect(warn.mock.calls).toEqual([
      [
        "1 of 2 of the files the final checks left weren't removed; the next start of The Office tries again.",
      ],
    ]);
    warn.mockRestore();
    await checkouts.open(run, commit);
    await expect(checkouts.run(run, command(READ))).resolves.toMatchObject({ outcome: "passed" });
    await checkouts.sweep();
    expect(await readdir(checkouts.folder)).toEqual([]);
  });
});
