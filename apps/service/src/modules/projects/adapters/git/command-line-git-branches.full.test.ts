import { randomUUID } from "node:crypto";
import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { externalCallsForTests } from "../../../../platform/external-calls/external-calls.fixtures.js";
import { officeIdentityForTests } from "../../../office-identity/index.fixtures.js";
import { GitCommandFailed } from "../../ports/git.js";
import { CommandLineGit } from "./command-line-git.js";
import { exists, serviceVariables, WorktreeMaker } from "./command-line-git.fixtures.js";
import { RepositoryLocks } from "./repository-locks.js";
import {
  commitOnOrigin,
  createTemporaryRepository,
  gitIn,
  type TemporaryRepository,
  REAL_GIT_TEST,
} from "./temporary-repository.fixtures.js";

const git = new CommandLineGit(
  new RepositoryLocks(),
  officeIdentityForTests(),
  externalCallsForTests(),
);
let repository: TemporaryRepository;
let worktrees: WorktreeMaker;
let firstCommit: string;

beforeAll(async () => {
  repository = await createTemporaryRepository();
  worktrees = new WorktreeMaker(git, repository);
  firstCommit = gitIn(repository.path, "rev-parse", "main");
});

afterAll(async () => {
  await repository.remove();
});

async function anEmptyRepository(): Promise<string> {
  const path = join(repository.folder, `empty-${randomUUID().slice(0, 8)}`);
  gitIn(repository.folder, "init", "--quiet", "--initial-branch", "master", path);
  gitIn(path, "config", "user.name", "The Office");
  gitIn(path, "config", "user.email", "office@localhost");
  return path;
}

describe("CommandLineGit's first commit", REAL_GIT_TEST, () => {
  it("tells a repository without commits from one with them", async () => {
    await expect(git.hasCommits(await anEmptyRepository())).resolves.toBe(false);
    await expect(git.hasCommits(repository.path)).resolves.toBe(true);
  });

  it("counts a remote-tracking branch as commits, as a clone made while its remote was empty has", async () => {
    const path = await anEmptyRepository();
    gitIn(path, "fetch", "--quiet", repository.originPath, "+refs/heads/*:refs/remotes/origin/*");

    await expect(git.hasCommits(path)).resolves.toBe(true);
  });

  it("takes the names git takes for a branch", async () => {
    await expect(git.isBranchName("feature/new-shop")).resolves.toBe(true);
    for (const name of ["two..dots", "-leading", "ends.lock", "with space"]) {
      await expect(git.isBranchName(name)).resolves.toBe(false);
    }
  });

  it("makes the branch at one commit of the empty tree, with HEAD on it, running no hooks", async () => {
    const path = await anEmptyRepository();
    const hook = join(path, ".git", "hooks", "pre-commit");
    await writeFile(hook, "#!/bin/sh\nexit 1\n", { mode: 0o755 });

    const commit = await git.makeFirstCommit(path, "main", "Initial commit");

    expect(gitIn(path, "rev-parse", "main")).toBe(commit);
    expect(gitIn(path, "log", "--format=%s|%P", "main")).toBe("Initial commit|");
    expect(gitIn(path, "ls-tree", "main")).toBe("");
    expect(gitIn(path, "symbolic-ref", "HEAD")).toBe("refs/heads/main");
    expect(gitIn(path, "status", "--porcelain")).toBe("");
  });

  it("refuses a branch that is already there and leaves HEAD on a commit as it is", async () => {
    const path = await anEmptyRepository();
    const first = await git.makeFirstCommit(path, "main", "Initial commit");

    await expect(git.makeFirstCommit(path, "main", "Initial commit")).rejects.toBeInstanceOf(
      GitCommandFailed,
    );
    await git.makeFirstCommit(path, "other", "Initial commit");
    expect(gitIn(path, "rev-parse", "main")).toBe(first);
    expect(gitIn(path, "symbolic-ref", "HEAD")).toBe("refs/heads/main");
  });
});

describe("CommandLineGit.inspect", REAL_GIT_TEST, () => {
  it("knows a repository's top-level folder", async () => {
    await expect(git.inspect(repository.path)).resolves.toEqual({ kind: "repository" });
  });

  it("names the repository a folder inside one belongs to", async () => {
    const inspection = await git.inspect(join(repository.path, "src"));

    expect(inspection.kind).toBe("inside-a-repository");
    // The temp folder may be named differently by git, so only its end.
    expect(inspection.kind === "inside-a-repository" && inspection.root).toMatch(/repository$/);
  });

  it("tells a folder that is no repository, in git's words", async () => {
    await expect(git.inspect(repository.folder)).resolves.toMatchObject({
      kind: "not-a-repository",
      detail: expect.stringMatching(/not a git repository/i),
    });
  });

  it("tells a missing folder from a file", async () => {
    await expect(git.inspect(join(repository.folder, "nowhere"))).resolves.toEqual({
      kind: "missing",
    });
    await expect(git.inspect(join(repository.path, "src", "index.ts"))).resolves.toEqual({
      kind: "not-a-folder",
    });
  });
});

describe("CommandLineGit.hasBranch", REAL_GIT_TEST, () => {
  it("finds a local branch", async () => {
    await expect(git.hasBranch(repository.path, "main")).resolves.toBe(true);
  });

  it.each(["develop", "main..other", "-x"])("finds no branch %s", async (branch) => {
    await expect(git.hasBranch(repository.path, branch)).resolves.toBe(false);
  });
});

describe("CommandLineGit.localBranches", REAL_GIT_TEST, () => {
  it("lists the local branches by name, the checked-out one marked", async () => {
    const own = await createTemporaryRepository();
    try {
      gitIn(own.path, "branch", "release/1.0");

      await expect(git.localBranches(own.path)).resolves.toEqual([
        { name: "main", checkedOut: true },
        { name: "release/1.0", checkedOut: false },
      ]);
    } finally {
      await own.remove();
    }
  });
});

describe("CommandLineGit.fetch", REAL_GIT_TEST, () => {
  it("updates the remote-tracking branch and returns its commit", async () => {
    const commit = await commitOnOrigin(repository, "fetched", "fetched.txt");

    await expect(
      git.fetch(repository.path, { remote: "origin", branch: "fetched" }, serviceVariables),
    ).resolves.toBe(commit);
    expect(gitIn(repository.path, "rev-parse", "refs/remotes/origin/fetched")).toBe(commit);
  });

  it("refuses a branch the remote doesn't have, in git's words", async () => {
    const fetching = git.fetch(
      repository.path,
      { remote: "origin", branch: "nowhere" },
      serviceVariables,
    );

    await expect(fetching).rejects.toBeInstanceOf(GitCommandFailed);
    await expect(fetching).rejects.toThrow(/couldn't find remote ref/i);
  });
});

describe("CommandLineGit.remoteBranches", REAL_GIT_TEST, () => {
  it("reads the default branch and every branch without cloning", async () => {
    const branches = await git.remoteBranches(repository.originPath);

    expect(branches.defaultBranch).toBe("main");
    expect(branches.branches).toContain("main");
  });

  it("finds no default branch in a repository without commits", async () => {
    const empty = join(repository.folder, `empty-${randomUUID()}.git`);
    gitIn(repository.folder, "init", "--quiet", "--bare", empty);

    await expect(git.remoteBranches(empty)).resolves.toEqual({
      defaultBranch: undefined,
      branches: [],
    });
  });
});

/** A path for a clone in a folder of its own. */
function clonePath(): string {
  return join(repository.folder, "repositories", randomUUID(), "shop");
}

describe("CommandLineGit.clone", REAL_GIT_TEST, () => {
  it("clones the whole repository into the folder, telling how far it has got", async () => {
    const folder = clonePath();
    const progress: string[] = [];

    await git.clone({
      url: repository.originPath,
      folder,
      onProgress: ({ phase }) => progress.push(phase),
      signal: new AbortController().signal,
    });

    expect(gitIn(folder, "rev-parse", "HEAD")).toBe(firstCommit);
    expect(gitIn(folder, "branch", "--show-current")).toBe("main");
    expect(progress[0]).toBe("Cloning");
  });

  it("leaves no folder when git refuses", async () => {
    const folder = clonePath();
    const cloning = git.clone({
      url: join(repository.folder, "nowhere.git"),
      folder,
      onProgress: () => undefined,
      signal: new AbortController().signal,
    });

    await expect(cloning).rejects.toBeInstanceOf(GitCommandFailed);
    expect(await exists(folder)).toBe(false);
    expect(await readdir(join(folder, ".."))).toEqual([]);
  });
});

describe("CommandLineGit.push", REAL_GIT_TEST, () => {
  it("pushes a local branch into another branch of the remote when it adds to it", async () => {
    const worktree = await worktrees.aWorktree();
    await writeFile(join(worktree.path, "merged.txt"), "merged\n");
    const commit = await git.commit(worktree.path, "Add merged.txt", serviceVariables);
    const target = `target-${worktrees.count}`;
    gitIn(repository.path, "push", "--quiet", "origin", `main:refs/heads/${target}`);

    await git.push(
      repository.path,
      worktree.branch,
      { remote: "origin", branch: target },
      serviceVariables,
    );

    expect(gitIn(repository.originPath, "rev-parse", target)).toBe(commit);
    expect(gitIn(repository.path, "rev-parse", `refs/remotes/origin/${target}`)).toBe(commit);
  });

  it("is refused in the remote's words when the remote refuses it", async () => {
    const worktree = await worktrees.aWorktree();
    const hook = join(repository.originPath, "hooks", "pre-receive");
    await writeFile(hook, "#!/bin/sh\necho 'refusing every push' >&2\nexit 1\n", { mode: 0o755 });
    try {
      const pushing = git.push(
        repository.path,
        worktree.branch,
        { remote: "origin", branch: worktree.branch },
        serviceVariables,
      );

      await expect(pushing).rejects.toBeInstanceOf(GitCommandFailed);
      await expect(pushing).rejects.toThrow(/refusing every push/);
    } finally {
      await rm(hook);
    }
  });
});

describe("CommandLineGit.contains", REAL_GIT_TEST, () => {
  it("knows whether a revision was made on another", async () => {
    const worktree = await worktrees.aWorktree();
    await writeFile(join(worktree.path, "later.txt"), "later\n");
    await git.commit(worktree.path, "Add later.txt", serviceVariables);

    await expect(git.contains(repository.path, worktree.branch, "main")).resolves.toBe(true);
    await expect(git.contains(repository.path, "main", worktree.branch)).resolves.toBe(false);
  });

  it("throws for a revision git doesn't know", async () => {
    await expect(git.contains(repository.path, "main", "nowhere")).rejects.toBeInstanceOf(
      GitCommandFailed,
    );
  });
});

describe("CommandLineGit.listCommitsNotIn", REAL_GIT_TEST, () => {
  it("lists the newest commits none of the bases has, newest first, each subject whole", async () => {
    const worktree = await worktrees.aWorktree();
    const commits: string[] = [];
    for (const subject of ["Add one", "Fix  two (#12)", "Add three"]) {
      await writeFile(join(worktree.path, "listed.txt"), `${subject}\n`);
      await git.commit(worktree.path, `${subject}\n\nIts body.`, serviceVariables);
      commits.push(gitIn(worktree.path, "rev-parse", "HEAD"));
    }
    const [one = "", two = "", three = ""] = commits;
    const list = (bases: readonly string[], limit: number) =>
      git.listCommitsNotIn(repository.path, three, bases, limit);

    await expect(list([one], 10)).resolves.toEqual([
      { commit: three, subject: "Add three" },
      { commit: two, subject: "Fix  two (#12)" },
    ]);
    await expect(list(["main"], 1)).resolves.toEqual([{ commit: three, subject: "Add three" }]);
    await expect(list([three], 10)).resolves.toEqual([]);
    // Without a base, back to the first commit.
    expect((await list([], 10)).map(({ commit }) => commit)).toContain(
      gitIn(repository.path, "rev-parse", "main"),
    );
  });
});

describe("CommandLineGit.upstreamOf", REAL_GIT_TEST, () => {
  it("names the remote branch a branch tracks", async () => {
    gitIn(repository.path, "branch", "--quiet", "tracking", "main");
    await expect(git.upstreamOf(repository.path, "tracking")).resolves.toBeUndefined();

    gitIn(repository.path, "fetch", "--quiet", "origin");
    gitIn(repository.path, "branch", "--quiet", "--set-upstream-to=origin/main", "tracking");

    await expect(git.upstreamOf(repository.path, "tracking")).resolves.toEqual({
      remote: "origin",
      branch: "main",
    });
  });

  it("finds none for a branch that tracks a local one", async () => {
    gitIn(repository.path, "branch", "--quiet", "--track", "tracking-local", "main");

    await expect(git.upstreamOf(repository.path, "tracking-local")).resolves.toBeUndefined();
  });
});

describe("CommandLineGit.trackingMarkOf", REAL_GIT_TEST, () => {
  it("stays the same until the branch's tracking, the remote's URL or the branch itself changes", async () => {
    gitIn(repository.path, "branch", "--quiet", "marked", "main");
    const mark = async (): Promise<string | undefined> =>
      git.trackingMarkOf(repository.path, "marked");
    const first = await mark();

    expect(first).toBeDefined();
    expect(await mark()).toBe(first);
    gitIn(repository.path, "fetch", "--quiet", "origin");
    gitIn(repository.path, "branch", "--quiet", "--set-upstream-to=origin/main", "marked");
    const tracking = await mark();
    expect(tracking).not.toBe(first);
    gitIn(repository.path, "remote", "set-url", "origin", `${repository.folder}/elsewhere.git`);
    const moved = await mark();
    expect(moved).not.toBe(tracking);
    gitIn(repository.path, "branch", "--quiet", "--delete", "--force", "marked");
    expect(await mark()).not.toBe(moved);
  });

  it("stays the same while git writes the repository's other files, and changes with packed refs", async () => {
    gitIn(repository.path, "branch", "--quiet", "marked", "main");
    const mark = async (): Promise<string | undefined> =>
      git.trackingMarkOf(repository.path, "marked");
    const first = await mark();

    // Each renamed into .git, as a Task's merge or a status in the repository writes them.
    gitIn(repository.path, "update-ref", "ORIG_HEAD", "HEAD");
    await writeFile(join(repository.path, "touched.txt"), "touched\n");
    gitIn(repository.path, "add", "touched.txt");
    expect(await mark()).toBe(first);
    // Packed, the loose ref is gone: deleting the branch then rewrites packed-refs alone.
    gitIn(repository.path, "pack-refs", "--all");
    const packed = await mark();
    expect(packed).not.toBe(first);
    gitIn(repository.path, "branch", "--quiet", "--delete", "--force", "marked");
    expect(await mark()).not.toBe(packed);
  });

  it("can't tell one for a folder whose .git isn't a folder", async () => {
    const worktree = await worktrees.aWorktree();

    await expect(git.trackingMarkOf(worktree.path, worktree.branch)).resolves.toBeUndefined();
    const notARepository = join(repository.folder, "plain");
    await mkdir(notARepository);
    await expect(git.trackingMarkOf(notARepository, "main")).resolves.toBeUndefined();
  });

  it("gives a folder that isn't there one mark, until it is made again", async () => {
    const mark = async (): Promise<string | undefined> =>
      git.trackingMarkOf(repository.path, "main");
    const present = await mark();
    const away = join(repository.folder, "away");

    await rename(repository.path, away);
    const gone = await mark();
    expect(gone).toBeDefined();
    expect(await mark()).toBe(gone);
    expect(gone).not.toBe(present);
    await rename(away, repository.path);
    expect(await mark()).toBe(present);
  });
});
