import { access, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { officeIdentityForTests } from "../../office-identity/index.fixtures.js";
import { PUBLISHING_TEST, PublishingTestbed } from "../adapters/git/publishing-testbed.fixtures.js";
import { commitOnOrigin, gitIn } from "../adapters/git/temporary-repository.fixtures.js";
import { ShellCommandRunner } from "../adapters/shell/shell-command-runner.js";
import type { Project } from "../domain/project.js";
import { BranchPublicationChecks } from "./branch-publication-checks.js";
import { CodeHosts } from "./code-hosts.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import { ProjectRemotes } from "./project-remotes.js";
import type { ProjectService } from "./project-service.js";
import { RepositoryFiles } from "./repository-files.js";
import { TaskWorktrees } from "./task-worktrees.js";

// The lists the pages wait for, on real git, while a fetch of the remote hangs and holds the
// repository's lock.
let testbed: PublishingTestbed;
let project: Project;
let worktrees: TaskWorktrees;
let checks: BranchPublicationChecks;

beforeAll(async () => {
  testbed = await PublishingTestbed.create();
  project = testbed.mergingProject();
  const projects = { read: () => Promise.resolve(project) } as unknown as ProjectService;
  const commands = new ProjectCommandRunner(new ShellCommandRunner());
  const files = new RepositoryFiles(
    projects,
    testbed.git,
    testbed.worktrees,
    commands,
    new ProjectRemotes(testbed.git, officeIdentityForTests()),
  );
  // Listing the branches reads the repository's files alone.
  const unused = undefined as never;
  worktrees = new TaskWorktrees(
    projects,
    testbed.worktrees,
    commands,
    unused,
    unused,
    unused,
    unused,
    unused,
    files,
    unused,
  );
  checks = new BranchPublicationChecks(
    projects,
    testbed.git,
    commands,
    new CodeHosts([testbed.pullRequests], OfficeTestInstance.OFF),
    testbed.worktrees,
    testbed.taskBases,
    testbed.targetCheckouts,
  );
});

afterAll(async () => {
  await testbed.remove();
});

it(
  "lists the known branches while a fetch hangs, and the remote's once it ends",
  PUBLISHING_TEST,
  async () => {
    const { path, folder } = testbed.repository;
    await commitOnOrigin(testbed.repository, "just-pushed", "pushed.txt");
    const started = join(folder, "fetch-started");
    const release = join(folder, "fetch-release");
    const uploadPack = join(folder, "hanging-upload-pack.sh");
    await writeFile(
      uploadPack,
      `#!/bin/sh\ntouch "${started}"\nwhile [ ! -e "${release}" ]; do sleep 0.05; done\nexec git-upload-pack "$@"\n`,
      { mode: 0o755 },
    );
    gitIn(path, "config", "remote.origin.uploadpack", uploadPack);

    let ended = false;
    const fetching = worktrees.branchChoices(project.id, { fetch: true }).finally(() => {
      ended = true;
    });
    try {
      await vi.waitFor(() => access(started), { timeout: 10_000 });

      const known = await worktrees.branchChoices(project.id, { fetch: false });
      const offered = await checks.listChoices(project.id, {
        source: undefined,
        target: "main",
        action: "merge",
      });

      expect(ended).toBe(false);
      expect(known.branches.map(({ name }) => name)).toEqual(["main"]);
      expect(offered.branches.map(({ name }) => name)).toEqual(["main"]);
    } finally {
      await writeFile(release, "");
    }

    const fetched = await fetching;
    expect(fetched.fetchProblem).toBeUndefined();
    expect(fetched.branches).toContainEqual({ name: "just-pushed", localOnly: false });
  },
);
