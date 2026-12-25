import { rename } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { externalCallsForTests } from "../../../platform/external-calls/external-calls.fixtures.js";
import { officeIdentityForTests } from "../../office-identity/index.fixtures.js";
import { CommandLineGit } from "../adapters/git/command-line-git.js";
import { RepositoryLocks } from "../adapters/git/repository-locks.js";
import {
  createTemporaryRepository,
  gitIn,
  REAL_GIT_TEST,
  type TemporaryRepository,
} from "../adapters/git/temporary-repository.fixtures.js";
import { aProject } from "../domain/project.fixtures.js";
import type { CodeHost } from "../ports/code-host.js";
import { CodeHosts } from "./code-hosts.js";
import { ProjectIssueHosts } from "./project-issue-hosts.js";

const GITHUB_URL = "https://github.com/office-user/shop.git";
const gitHub = {
  name: "GitHub",
  reaches: (remoteUrl: string) => remoteUrl.startsWith("https://github.com/"),
} as unknown as CodeHost;

describe("ProjectIssueHosts.codeHostNameOf", REAL_GIT_TEST, () => {
  let repository: TemporaryRepository;
  let git: CommandLineGit;
  let issueHosts: ProjectIssueHosts;

  beforeEach(async () => {
    repository = await createTemporaryRepository();
    git = new CommandLineGit(
      new RepositoryLocks(),
      officeIdentityForTests(),
      externalCallsForTests(),
    );
    issueHosts = new ProjectIssueHosts(git, new CodeHosts([gitHub]));
  });

  afterEach(async () => {
    await repository.remove();
  });

  it("runs git again only once the repository's tracking changed, and names the host it changed to", async () => {
    gitIn(repository.path, "fetch", "--quiet", "origin");
    gitIn(repository.path, "branch", "--quiet", "--set-upstream-to=origin/main", "main");
    const project = aProject({ path: repository.path, baseBranch: "main" });
    const upstreamOf = vi.spyOn(git, "upstreamOf");

    expect(await issueHosts.codeHostNameOf(project)).toBeNull();
    expect(await issueHosts.codeHostNameOf(project)).toBeNull();
    expect(upstreamOf).toHaveBeenCalledTimes(1);

    gitIn(repository.path, "remote", "set-url", "origin", GITHUB_URL);
    expect(await issueHosts.codeHostNameOf(project)).toBe("GitHub");
    expect(await issueHosts.codeHostNameOf(project)).toBe("GitHub");
    expect(upstreamOf).toHaveBeenCalledTimes(2);
  });

  it("runs git once for a Project whose folder is gone, and again once it is back", async () => {
    gitIn(repository.path, "fetch", "--quiet", "origin");
    gitIn(repository.path, "branch", "--quiet", "--set-upstream-to=origin/main", "main");
    gitIn(repository.path, "remote", "set-url", "origin", GITHUB_URL);
    const project = aProject({ path: repository.path, baseBranch: "main" });
    const away = join(repository.folder, "away");
    const upstreamOf = vi.spyOn(git, "upstreamOf");

    await rename(repository.path, away);
    expect(await issueHosts.codeHostNameOf(project)).toBeNull();
    expect(await issueHosts.codeHostNameOf(project)).toBeNull();
    expect(upstreamOf).toHaveBeenCalledTimes(1);

    await rename(away, repository.path);
    expect(await issueHosts.codeHostNameOf(project)).toBe("GitHub");
    expect(upstreamOf).toHaveBeenCalledTimes(2);
  });
});
