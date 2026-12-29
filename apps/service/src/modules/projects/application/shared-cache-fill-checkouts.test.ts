import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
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
  REAL_GIT_TEST,
  type TemporaryRepository,
} from "../adapters/git/temporary-repository.fixtures.js";
import { ShellCommandRunner } from "../adapters/shell/shell-command-runner.js";
import type { Project } from "../domain/project.js";
import { aProject } from "../domain/project.fixtures.js";
import type { ProjectRepository } from "../ports/project-repository.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import { SharedCacheFillSources } from "./shared-cache-fill-sources.js";
import { TaskBasesForTests } from "./task-bases.fixtures.js";

const FILL = "3c1f0e2d-5b4a-4c6d-8e7f-9a0b1c2d3e4f";

let repository: TemporaryRepository;
let fillsFolder: string;
let project: Project;
let sources: SharedCacheFillSources;

beforeAll(async () => {
  repository = await createTemporaryRepository();
  gitIn(repository.path, "fetch", "--quiet", "origin");
  gitIn(repository.path, "branch", "--quiet", "--set-upstream-to=origin/main", "main");
  const officeData = new OfficeDataDirectory(join(repository.folder, "office-data"));
  fillsFolder = officeData.folder("shared-cache-fills");
  project = aProject({ path: repository.path });
  const projects: Pick<ProjectRepository, "find"> = {
    find: (id) => Promise.resolve(id === project.id ? project : undefined),
  };
  const git = new CommandLineGit(
    new RepositoryLocks(),
    officeIdentityForTests(),
    externalCallsForTests(),
  );
  sources = new SharedCacheFillSources(
    projects as ProjectRepository,
    new TaskBasesForTests(git),
    git,
    new ProjectCommandRunner(new ShellCommandRunner()),
    officeData,
  );
}, REAL_GIT_TEST.timeout);

afterAll(async () => {
  await repository.remove();
});

describe("A Shared cache fill's checkout (spec §5.5)", REAL_GIT_TEST, () => {
  it("writes the freshly fetched base branch's files with no .git, and removes them with the log", async () => {
    const tip = await commitOnOrigin(repository, "main", "versions.toml", "kotlin = 2.1\n");

    const commit = await sources.freshBase(project.id);
    const checkout = await sources.checkOut(project.id, FILL, commit);
    await writeFile(sources.logFileOf(FILL), "Running Test.\n");

    expect(commit).toBe(tip);
    expect(checkout).toBe(join(fillsFolder, FILL));
    await expect(readFile(join(checkout, "versions.toml"), "utf8")).resolves.toBe("kotlin = 2.1\n");
    await expect(stat(join(checkout, ".git"))).rejects.toMatchObject({ code: "ENOENT" });

    await sources.remove(FILL);
    await sources.remove(FILL);

    await expect(stat(checkout)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(stat(sources.logFileOf(FILL))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("sweeps every checkout and log a cut-off fill left", async () => {
    await mkdir(join(fillsFolder, FILL), { recursive: true });
    await writeFile(sources.logFileOf(FILL), "cut off");

    await sources.sweep();

    await expect(stat(fillsFolder)).rejects.toMatchObject({ code: "ENOENT" });
  });
});
