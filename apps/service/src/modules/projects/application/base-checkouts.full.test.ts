import { mkdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { externalCallsForTests } from "../../../platform/external-calls/external-calls.fixtures.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { CommandLineGit } from "../adapters/git/command-line-git.js";
import { RepositoryLocks } from "../adapters/git/repository-locks.js";
import {
  commitOnOrigin,
  createTemporaryRepository,
  gitIn,
  type TemporaryRepository,
} from "../adapters/git/temporary-repository.fixtures.js";
import { ShellCommandRunner } from "../adapters/shell/shell-command-runner.js";
import type { Project } from "../domain/project.js";
import { aProject } from "../domain/project.fixtures.js";
import { Git, type GitVariables, type NewWorktree } from "../ports/git.js";
import { ProjectRepository } from "../ports/project-repository.js";
import { BaseCheckouts } from "./base-checkouts.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import { Worktrees } from "./worktrees.js";
import { TaskBasesForTests } from "./task-bases.fixtures.js";
import { officeIdentityForTests } from "../../office-identity/index.fixtures.js";
import { taskCommandsOver } from "./task-command-runner.fixtures.js";

/** The Projects as kept: only listing them matters here. */
class ListedProjects extends ProjectRepository {
  constructor(readonly projects: Project[]) {
    super();
  }

  list(): Promise<readonly Project[]> {
    return Promise.resolve(this.projects);
  }

  add = notUsed;
  find = notUsed;
  update = notUsed;
}

function notUsed(): never {
  throw new Error("Not used by base checkouts.");
}

/** Holds each fetch until `expected` have started, then fails them, the first one last. */
class FetchesThatMeet extends Worktrees {
  private readonly started: (() => void)[] = [];

  constructor(
    private readonly expected: number,
    git: Git,
    commands: ProjectCommandRunner,
    officeData: OfficeDataDirectory,
  ) {
    super(git, commands, taskCommandsOver(commands, git), officeData, new TaskBasesForTests(git));
  }

  override freshBase(): Promise<never> {
    return new Promise((_, reject) => {
      this.started.push(() => reject(new Error("No origin.")));
      if (this.started.length < this.expected) return;
      for (const fail of this.started.toReversed()) fail();
    });
  }
}

/** Holds each fetch until it is let go, then fails it; counts the fetches started. */
class HeldFetches extends Worktrees {
  private readonly held: (() => void)[] = [];

  constructor(git: Git, commands: ProjectCommandRunner, officeData: OfficeDataDirectory) {
    super(git, commands, taskCommandsOver(commands, git), officeData, new TaskBasesForTests(git));
  }

  get started(): number {
    return this.held.length;
  }

  override freshBase(): Promise<never> {
    return new Promise((_, reject) => {
      this.held.push(() => reject(new Error("No origin.")));
    });
  }

  letGo(fetch: number): void {
    this.held[fetch]?.();
  }
}

/** Real git, but checking nothing out under `initiative-bases/` while `failing` is set. */
class InitiativeCheckoutsThatFail extends CommandLineGit {
  failing = false;

  override checkoutDetached(
    worktreePath: string,
    commit: string,
    variables: GitVariables,
  ): Promise<void> {
    this.refuseOnInitiative(worktreePath);
    return super.checkoutDetached(worktreePath, commit, variables);
  }

  override addWorktree(
    repositoryPath: string,
    worktree: NewWorktree,
    variables: GitVariables,
  ): Promise<void> {
    this.refuseOnInitiative(worktree.path);
    return super.addWorktree(repositoryPath, worktree, variables);
  }

  private refuseOnInitiative(path: string): void {
    if (this.failing && path.includes("initiative-bases")) throw new Error("No disk space.");
  }
}

/** A repository of its own whose main tracks its origin's, read as the Projects listed. */
async function initiativeCheckouts(projectIds: readonly string[]) {
  const own = await createTemporaryRepository();
  gitIn(own.path, "fetch", "--quiet", "origin");
  gitIn(own.path, "branch", "--quiet", "--set-upstream-to=origin/main", "main");
  const git = new InitiativeCheckoutsThatFail(
    new RepositoryLocks(),
    officeIdentityForTests(),
    externalCallsForTests(),
  );
  const commands = new ProjectCommandRunner(new ShellCommandRunner());
  const officeData = new OfficeDataDirectory(join(own.folder, "office-data"));
  const listed = new ListedProjects(
    projectIds.map((id) => aProject({ id, name: id, path: own.path })),
  );
  const initiativeBases = new BaseCheckouts(
    listed,
    git,
    new Worktrees(
      git,
      commands,
      taskCommandsOver(commands, git),
      officeData,
      new TaskBasesForTests(git),
    ),
    commands,
    officeData,
  );
  return { repository: own, git, officeData, checkouts: initiativeBases };
}

/** Moves the local branch on by a commit of its own, as a Publish into it does, and answers it. */
function committedOn(repositoryPath: string, branch: string): string {
  const commit = gitIn(
    repositoryPath,
    "commit-tree",
    `${branch}^{tree}`,
    "-p",
    branch,
    "-m",
    "Done in the Initiative",
  );
  gitIn(repositoryPath, "update-ref", `refs/heads/${branch}`, commit);
  return commit;
}

// Real git on a temporary repository whose main tracks its origin's.
let repository: TemporaryRepository;
let project: Project;
let projects: ListedProjects;
let checkouts: BaseCheckouts;

beforeAll(async () => {
  repository = await createTemporaryRepository();
  gitIn(repository.path, "fetch", "--quiet", "origin");
  gitIn(repository.path, "branch", "--quiet", "--set-upstream-to=origin/main", "main");
  project = aProject({ path: repository.path });
  projects = new ListedProjects([project]);
  const git = new CommandLineGit(
    new RepositoryLocks(),
    officeIdentityForTests(),
    externalCallsForTests(),
  );
  const commands = new ProjectCommandRunner(new ShellCommandRunner());
  const officeData = new OfficeDataDirectory(join(repository.folder, "office-data"));
  checkouts = new BaseCheckouts(
    projects,
    git,
    new Worktrees(
      git,
      commands,
      taskCommandsOver(commands, git),
      officeData,
      new TaskBasesForTests(git),
    ),
    commands,
    officeData,
  );
});

afterAll(async () => {
  await repository.remove();
});

describe("BaseCheckouts", () => {
  it("makes the folder a chat session works in when there is no Project yet", async () => {
    const officeData = new OfficeDataDirectory(join(repository.folder, "empty-office-data"));
    const git = new CommandLineGit(
      new RepositoryLocks(),
      officeIdentityForTests(),
      externalCallsForTests(),
    );
    const commands = new ProjectCommandRunner(new ShellCommandRunner());
    const empty = new BaseCheckouts(
      new ListedProjects([]),
      git,
      new Worktrees(
        git,
        commands,
        taskCommandsOver(commands, git),
        officeData,
        new TaskBasesForTests(git),
      ),
      commands,
      officeData,
    );

    await expect(empty.refresh()).resolves.toEqual([]);
    expect((await stat(empty.folder)).isDirectory()).toBe(true);
  });

  it("names each Project's checkout under bases/ without running git", async () => {
    const folder = join(repository.folder, "office-data", "bases");

    expect(checkouts.folder).toBe(folder);
    await expect(checkouts.list()).resolves.toEqual([
      {
        projectId: "admin-panel",
        name: "Admin panel",
        baseBranch: "main",
        folder: join(folder, "admin-panel"),
      },
    ]);
  });

  it("checks the freshly fetched base branch out, and moves it on at the next refresh", async () => {
    const first = await commitOnOrigin(repository, "main", "first.txt");

    const [checkout] = await checkouts.refresh();

    const folder = checkout?.folder ?? "";
    expect(gitIn(folder, "rev-parse", "HEAD")).toBe(first);
    const second = await commitOnOrigin(repository, "main", "second.txt");
    await checkouts.refresh();
    expect(gitIn(folder, "rev-parse", "HEAD")).toBe(second);
    await expect(readFile(join(folder, "second.txt"), "utf8")).resolves.toBe("from the origin\n");
    // Real git, two commits on the origin and two refreshes: slow under a full run.
  }, 30_000);

  it("keeps the checkout it had when the fetch fails, and leaves out a Project with none", async () => {
    const [before] = await checkouts.refresh();
    const head = gitIn(before?.folder ?? "", "rev-parse", "HEAD");
    projects.projects.push(
      aProject({ id: "missing", name: "Missing", path: join(repository.folder, "gone") }),
    );
    gitIn(repository.path, "remote", "set-url", "origin", join(repository.folder, "no-origin"));

    const refreshed = await checkouts.refresh();

    expect(refreshed.map(({ projectId }) => projectId)).toEqual(["admin-panel"]);
    expect(gitIn(before?.folder ?? "", "rev-parse", "HEAD")).toBe(head);
  });

  it("refreshes Projects side by side, and answers them in their order", async () => {
    const officeData = new OfficeDataDirectory(join(repository.folder, "side-by-side-office-data"));
    const git = new CommandLineGit(
      new RepositoryLocks(),
      officeIdentityForTests(),
      externalCallsForTests(),
    );
    const commands = new ProjectCommandRunner(new ShellCommandRunner());
    // Their repository is there, or no fetch would start.
    const sideBySide = new BaseCheckouts(
      new ListedProjects([
        aProject({ id: "first", path: repository.path }),
        aProject({ id: "second", path: repository.path }),
      ]),
      git,
      new FetchesThatMeet(2, git, commands, officeData),
      commands,
      officeData,
    );
    await mkdir(join(sideBySide.folder, "first"), { recursive: true });
    await mkdir(join(sideBySide.folder, "second"), { recursive: true });

    const refreshed = await sideBySide.refresh();

    expect(refreshed.map(({ projectId }) => projectId)).toEqual(["first", "second"]);
  });

  it("answers refreshes asked for while one runs with one sweep after it, which fetches anew", async () => {
    const officeData = new OfficeDataDirectory(join(repository.folder, "overlapping-office-data"));
    const git = new CommandLineGit(
      new RepositoryLocks(),
      officeIdentityForTests(),
      externalCallsForTests(),
    );
    const commands = new ProjectCommandRunner(new ShellCommandRunner());
    const fetches = new HeldFetches(git, commands, officeData);
    const overlapping = new BaseCheckouts(
      new ListedProjects([aProject({ id: "only", path: repository.path })]),
      git,
      fetches,
      commands,
      officeData,
    );
    await mkdir(join(overlapping.folder, "only"), { recursive: true });

    const running = overlapping.refresh();
    await expect.poll(() => fetches.started).toBe(1);
    const afterIt = [overlapping.refresh(), overlapping.refresh()];
    fetches.letGo(0);
    await running;
    await expect.poll(() => fetches.started).toBe(2);
    fetches.letGo(1);
    const answered = await Promise.all(afterIt);

    expect(answered.map((sweep) => sweep.map(({ projectId }) => projectId))).toEqual([
      ["only"],
      ["only"],
    ]);
    expect(fetches.started).toBe(2);
  });

  it("waits as The Office stops for the sweep running and the one queued after it", async () => {
    const officeData = new OfficeDataDirectory(join(repository.folder, "stopping-office-data"));
    const git = new CommandLineGit(
      new RepositoryLocks(),
      officeIdentityForTests(),
      externalCallsForTests(),
    );
    const commands = new ProjectCommandRunner(new ShellCommandRunner());
    const fetches = new HeldFetches(git, commands, officeData);
    const stopping = new BaseCheckouts(
      new ListedProjects([aProject({ id: "only", path: repository.path })]),
      git,
      fetches,
      commands,
      officeData,
    );
    await mkdir(join(stopping.folder, "only"), { recursive: true });
    void stopping.refresh();
    await expect.poll(() => fetches.started).toBe(1);
    const queued = stopping.refresh();
    let stopped = false;

    const shutdown = stopping.beforeApplicationShutdown().then(() => (stopped = true));
    fetches.letGo(0);
    await expect.poll(() => fetches.started).toBe(2);
    expect(stopped).toBe(false);
    fetches.letGo(1);
    await shutdown;

    expect(stopped).toBe(true);
    expect((await queued).map(({ projectId }) => projectId)).toEqual(["only"]);
  });
});

describe("BaseCheckouts on an Initiative", () => {
  const READS = { shortName: "sync", branch: "initiative/sync", projectIds: ["admin-panel"] };
  let setup: Awaited<ReturnType<typeof initiativeCheckouts>>;
  let onTheBranch: string;

  beforeAll(async () => {
    setup = await initiativeCheckouts(["admin-panel", "site"]);
    onTheBranch = join(setup.officeData.folder("initiative-bases"), "sync", "admin-panel");
  });

  afterAll(async () => {
    await setup.repository.remove();
  });

  it("names the Initiative's branch gone where the repository hasn't it, and its checkout once it has", async () => {
    const bases = setup.officeData.folder("bases");

    expect(setup.checkouts.initiativeFolder("sync")).toBe(
      join(setup.officeData.folder("initiative-bases"), "sync"),
    );
    await expect(setup.checkouts.listOnInitiative(READS)).resolves.toEqual([
      expect.objectContaining({
        projectId: "admin-panel",
        folder: join(bases, "admin-panel"),
        initiativeBranch: { branch: "initiative/sync", gone: true },
      }),
      { projectId: "site", name: "site", baseBranch: "main", folder: join(bases, "site") },
    ]);
    gitIn(setup.repository.path, "branch", "initiative/sync", "main");
    await expect(setup.checkouts.listOnInitiative(READS)).resolves.toEqual([
      expect.objectContaining({
        folder: onTheBranch,
        initiativeBranch: { branch: "initiative/sync", gone: false },
      }),
      { projectId: "site", name: "site", baseBranch: "main", folder: join(bases, "site") },
    ]);
  });

  it("checks the Initiative's branch out detached at its commit, follows it as it moves, and reads every other Project at its base", async () => {
    const first = committedOn(setup.repository.path, "initiative/sync");

    const refreshed = await setup.checkouts.refreshOnInitiative(READS);

    expect(refreshed).toEqual([
      expect.objectContaining({
        projectId: "admin-panel",
        folder: onTheBranch,
        initiativeBranch: { branch: "initiative/sync", gone: false },
      }),
      {
        projectId: "site",
        name: "site",
        baseBranch: "main",
        folder: join(setup.officeData.folder("bases"), "site"),
      },
    ]);
    expect(gitIn(onTheBranch, "rev-parse", "HEAD")).toBe(first);
    expect(gitIn(onTheBranch, "rev-parse", "--abbrev-ref", "HEAD")).toBe("HEAD");
    const second = committedOn(setup.repository.path, "initiative/sync");
    await setup.checkouts.refreshOnInitiative(READS);
    expect(gitIn(onTheBranch, "rev-parse", "HEAD")).toBe(second);
  }, 30_000);

  it("keeps the checkout it had when checking the branch out fails, or reads the base when there was none", async () => {
    const head = gitIn(onTheBranch, "rev-parse", "HEAD");
    committedOn(setup.repository.path, "initiative/sync");
    setup.git.failing = true;

    const refreshed = await setup.checkouts.refreshOnInitiative({
      ...READS,
      projectIds: ["admin-panel", "site"],
    });

    setup.git.failing = false;
    expect(gitIn(onTheBranch, "rev-parse", "HEAD")).toBe(head);
    expect(refreshed).toEqual([
      expect.objectContaining({ folder: onTheBranch }),
      {
        projectId: "site",
        name: "site",
        baseBranch: "main",
        folder: join(setup.officeData.folder("bases"), "site"),
      },
    ]);
  }, 30_000);

  it("reads the base branch once the Initiative's branch is deleted, and removes its checkout", async () => {
    gitIn(setup.repository.path, "branch", "-D", "initiative/sync");

    const refreshed = await setup.checkouts.refreshOnInitiative(READS);

    expect(refreshed[0]).toEqual({
      projectId: "admin-panel",
      name: "admin-panel",
      baseBranch: "main",
      folder: join(setup.officeData.folder("bases"), "admin-panel"),
      initiativeBranch: { branch: "initiative/sync", gone: true },
    });
    await expect(stat(onTheBranch)).rejects.toThrow("ENOENT");
  }, 30_000);
});
