import { mkdir, mkdtemp, readdir, readFile, realpath, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, normalize, resolve } from "node:path";
import { Injectable } from "@nestjs/common";
import { ExternalCalls } from "../../../../platform/external-calls/external-calls.js";
import {
  Git,
  GitCommandFailed,
  type BranchChanges,
  type BranchTip,
  type ChangedFile,
  type CloneRequest,
  type CommitTree,
  type CommitsNotIn,
  type ListedCommit,
  type FolderInspection,
  type GitVariables,
  type Head,
  type ListedWorktree,
  type LocalBranch,
  type MergeConclusion,
  type MergeStart,
  type NamedRef,
  type NewWorktree,
  type RemoteBranches,
  type Upstream,
  type WorktreeCheckout,
  type WorktreeGit,
} from "../../ports/git.js";
import { OfficeIdentity } from "../../../office-identity/index.js";
import { readBranchTip } from "./git-branch-tip.js";
import { commitTreeOf } from "./git-commit-tree.js";
import { cloneRepository, reachedUrlOf, remoteBranchesOf } from "./git-clone.js";
import { GitProcess } from "./git-process.js";
import { RepositoryLocks } from "./repository-locks.js";

/** Fetches, pushes and checkouts of a large repository take longer than reading it. */
const LONG_TIMEOUT_MS = 300_000;
/** A folder a process left running still writes in may not be empty at the first try. */
const REMOVE_RETRIES = 5;
/** Enough files for a Brief to show the shape of a change; git counts the rest on one line. */
const DIFF_SUMMARY_FILES = 40;
const DIFF_SUMMARY_WIDTH = 120;
/**
 * The same diff whatever the user's git config says: no colours or external diff tools to parse
 * around, and renames found.
 */
const DIFF_OPTIONS = ["--no-color", "--no-ext-diff", "--find-renames"] as const;
/** More than anyone reads in the Changes tab; a lockfile's change alone can be megabytes. */
const DIFF_LIMIT_CHARACTERS = 1_000_000;
/** The tracking mark of a repository whose folder isn't there, unlike any of a folder's. */
const MISSING_FOLDER_MARK = "no folder";

/** The Office's git on a Project, each command on the Office identity (`GitProcess`). */
@Injectable()
export class CommandLineGit extends Git {
  private readonly process: GitProcess;

  constructor(
    private readonly locks: RepositoryLocks,
    identity: OfficeIdentity,
    externalCalls: ExternalCalls,
  ) {
    super();
    this.process = new GitProcess(identity, externalCalls);
  }

  async inspect(path: string): Promise<FolderInspection> {
    const entry = await stat(path).catch(() => undefined);
    if (!entry) return { kind: "missing" };
    if (!entry.isDirectory()) return { kind: "not-a-folder" };
    // --show-prefix is the folder's path inside the working tree, empty at its top level. Comparing
    // the paths instead would fail for a folder reached through a link.
    const result = await this.process.run({
      folder: path,
      gitArguments: ["rev-parse", "--show-prefix", "--show-toplevel"],
    });
    if (result.exitCode !== 0) {
      return { kind: "not-a-repository", detail: firstLine(result.stderr) };
    }
    const [prefix = "", root = ""] = lines(result.stdout);
    return prefix === ""
      ? { kind: "repository" }
      : { kind: "inside-a-repository", root: normalize(root) };
  }

  async remoteBranches(url: string): Promise<RemoteBranches> {
    return remoteBranchesOf(this.process, url);
  }

  async clone(request: CloneRequest): Promise<void> {
    return cloneRepository(this.process, request);
  }

  async readBranchTip<Result>(
    url: string,
    branch: string,
    read: (tip: CommitTree) => Promise<Result>,
  ): Promise<Result> {
    return readBranchTip(this.process, url, branch, read);
  }

  commitTree(repositoryPath: string, commit: string): CommitTree {
    return commitTreeOf(this.process, repositoryPath, commit);
  }

  async reachedUrlOf(url: string): Promise<string> {
    return reachedUrlOf(this.process, url);
  }

  async fetchBranches(repositoryPath: string, remote: string, signal: AbortSignal): Promise<void> {
    const reached = await this.fetchUrlOf(repositoryPath, remote);
    await this.locked(repositoryPath, () =>
      this.process.output({
        folder: repositoryPath,
        gitArguments: [
          "fetch",
          "--quiet",
          "--prune",
          "--no-tags",
          "--",
          remote,
          `+refs/heads/*:refs/remotes/${remote}/*`,
        ],
        reaches: { remote: reached, operation: "fetch" },
        timeoutMs: LONG_TIMEOUT_MS,
        signal,
      }),
    );
  }

  async hasBranch(repositoryPath: string, branch: string): Promise<boolean> {
    const result = await this.process.run({
      folder: repositoryPath,
      gitArguments: ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}^{commit}`],
    });
    return result.exitCode === 0;
  }

  async hasRemoteBranch(repositoryPath: string, upstream: Upstream): Promise<boolean> {
    const result = await this.process.run({
      folder: repositoryPath,
      gitArguments: [
        "rev-parse",
        "--verify",
        "--quiet",
        `refs/remotes/${upstream.remote}/${upstream.branch}^{commit}`,
      ],
    });
    return result.exitCode === 0;
  }

  async trackRemoteBranch(repositoryPath: string, upstream: Upstream): Promise<void> {
    await this.locked(repositoryPath, () =>
      this.process.output({
        folder: repositoryPath,
        gitArguments: [
          "branch",
          "--track",
          "--",
          upstream.branch,
          `refs/remotes/${upstream.remote}/${upstream.branch}`,
        ],
      }),
    );
  }

  async setUpstream(repositoryPath: string, branch: string, upstream: Upstream): Promise<void> {
    await this.locked(repositoryPath, () =>
      this.process.output({
        folder: repositoryPath,
        gitArguments: [
          "branch",
          `--set-upstream-to=${upstream.remote}/${upstream.branch}`,
          "--",
          branch,
        ],
      }),
    );
  }

  async hasCommits(repositoryPath: string): Promise<boolean> {
    const output = await this.process.output({
      folder: repositoryPath,
      gitArguments: [
        "for-each-ref",
        "--count=1",
        "--format=%(refname)",
        "refs/heads",
        "refs/remotes",
      ],
    });
    return output.trim() !== "";
  }

  async isBranchName(name: string): Promise<boolean> {
    const result = await this.process.run({
      folder: tmpdir(),
      gitArguments: ["check-ref-format", "--branch", name],
    });
    return result.exitCode === 0;
  }

  async makeFirstCommit(repositoryPath: string, branch: string, message: string): Promise<string> {
    return this.locked(repositoryPath, async () => {
      // `mktree` of nothing is the empty tree, in whichever hash the repository uses.
      const tree = await this.process.output({
        folder: repositoryPath,
        gitArguments: ["mktree"],
        input: "",
      });
      const commit = await this.process.output({
        folder: repositoryPath,
        gitArguments: ["commit-tree", tree.trim(), "-F", "-"],
        input: message,
      });
      const first = commit.trim();
      // An empty old value makes git refuse a branch that is already there.
      await this.process.output({
        folder: repositoryPath,
        gitArguments: ["update-ref", `refs/heads/${branch}`, first, ""],
      });
      const head = await this.process.run({
        folder: repositoryPath,
        gitArguments: ["rev-parse", "--verify", "--quiet", "HEAD^{commit}"],
      });
      if (head.exitCode !== 0) {
        await this.process.output({
          folder: repositoryPath,
          gitArguments: ["symbolic-ref", "HEAD", `refs/heads/${branch}`],
        });
      }
      return first;
    });
  }

  async setFetchUrl(repositoryPath: string, remote: string, url: string): Promise<void> {
    await this.locked(repositoryPath, () =>
      this.process.output({
        folder: repositoryPath,
        gitArguments: ["remote", "set-url", "--", remote, url],
      }),
    );
  }

  async localBranches(repositoryPath: string): Promise<readonly LocalBranch[]> {
    const output = await this.process.output({
      folder: repositoryPath,
      gitArguments: ["for-each-ref", "--format=%(HEAD)%00%(refname:short)", "refs/heads"],
    });
    return output
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => {
        const [head = "", name = ""] = line.split("\0");
        return { name, checkedOut: head === "*" };
      });
  }

  async branchTips(
    repositoryPath: string,
    remote: string | undefined,
  ): Promise<readonly BranchTip[]> {
    const remotePrefix = remote === undefined ? undefined : `refs/remotes/${remote}/`;
    const output = await this.process.output({
      folder: repositoryPath,
      gitArguments: [
        "for-each-ref",
        "--format=%(refname)%00%(objectname)%00%(symref)",
        // A pattern matches whole names between slashes: `origin` never takes `origin-mirror`.
        "refs/heads",
        ...(remote === undefined ? [] : [`refs/remotes/${remote}`]),
      ],
    });
    return output
      .split("\n")
      .filter((line) => line !== "")
      .flatMap((line): BranchTip[] => {
        const [ref = "", commit = "", symref = ""] = line.split("\0");
        if (symref !== "") return [];
        if (ref.startsWith("refs/heads/")) {
          return [{ name: ref.slice("refs/heads/".length), kind: "local", commit }];
        }
        if (remotePrefix !== undefined && ref.startsWith(remotePrefix)) {
          return [{ name: ref.slice("refs/remotes/".length), kind: "remote", commit }];
        }
        return [];
      });
  }

  async upstreamOf(repositoryPath: string, branch: string): Promise<Upstream | undefined> {
    const output = await this.process.output({
      folder: repositoryPath,
      gitArguments: [
        "for-each-ref",
        "--format=%(upstream:remotename)%00%(upstream:remoteref)",
        `refs/heads/${branch}`,
      ],
    });
    const [remote = "", remoteRef = ""] = output.trim().split("\0");
    // A branch tracking another local branch names "." as its remote.
    if (remote === "" || remote === "." || !remoteRef.startsWith("refs/heads/")) return undefined;
    return { remote, branch: remoteRef.slice("refs/heads/".length) };
  }

  /**
   * The change times and sizes of the repository's config, of its packed-refs (or that it has none)
   * and of the folder holding the branch's loose ref, which a ref's creation or removal changes.
   * Git writes each by renaming a lock file in, so each write changes its time. Not the `.git`
   * folder's own time, which almost every git command changes (FETCH_HEAD, ORIG_HEAD, the index's
   * lock), so the mark would rarely last while Tasks work in the repository.
   */
  async trackingMarkOf(repositoryPath: string, branch: string): Promise<string | undefined> {
    const gitFolder = join(repositoryPath, ".git");
    try {
      const [folder, ...marked] = await Promise.all([
        stat(gitFolder),
        stat(join(gitFolder, "config")),
        stat(dirname(join(gitFolder, "refs", "heads", branch))),
        stat(join(gitFolder, "packed-refs")).catch(() => undefined),
      ]);
      if (!folder.isDirectory()) return undefined;
      return marked.map((file) => (file ? `${file.mtimeMs}:${file.size}` : "none")).join(" ");
    } catch {
      // A removed folder stays so until it is made again, which changes its mark: git, started in
      // it, has nothing to read meanwhile.
      return (await stat(repositoryPath).then(() => false, isMissing))
        ? MISSING_FOLDER_MARK
        : undefined;
    }
  }

  async commitOf(repositoryPath: string, revision: string): Promise<string> {
    return commitOf(this.process, repositoryPath, revision);
  }

  async subjectOf(repositoryPath: string, commit: string): Promise<string> {
    const output = await this.process.output({
      folder: repositoryPath,
      gitArguments: ["log", "--max-count=1", "--format=%s", `${commit}^{commit}`, "--"],
    });
    return output.trim();
  }

  async fetchUrlOf(repositoryPath: string, remote: string): Promise<string> {
    const output = await this.process.output({
      folder: repositoryPath,
      gitArguments: ["ls-remote", "--get-url", "--", remote],
    });
    return output.trim();
  }

  async fetch(
    repositoryPath: string,
    upstream: Upstream,
    variables: GitVariables,
  ): Promise<string> {
    const trackingRef = trackingRefOf(upstream);
    const remote = await this.fetchUrlOf(repositoryPath, upstream.remote);
    await this.locked(repositoryPath, () =>
      this.process.output({
        folder: repositoryPath,
        // `--` keeps a remote or branch from being read as an option.
        gitArguments: [
          "fetch",
          "--quiet",
          "--no-tags",
          "--",
          upstream.remote,
          `+refs/heads/${upstream.branch}:${trackingRef}`,
        ],
        reaches: { remote, operation: "fetch" },
        variables,
        timeoutMs: LONG_TIMEOUT_MS,
      }),
    );
    return commitOf(this.process, repositoryPath, trackingRef);
  }

  async fetchRemote(
    repositoryPath: string,
    remote: string,
    variables: GitVariables,
  ): Promise<void> {
    const reached = await this.fetchUrlOf(repositoryPath, remote);
    await this.locked(repositoryPath, () =>
      this.process.output({
        folder: repositoryPath,
        gitArguments: [
          "fetch",
          "--quiet",
          "--no-tags",
          "--",
          remote,
          `+refs/heads/*:refs/remotes/${remote}/*`,
        ],
        reaches: { remote: reached, operation: "fetch" },
        variables,
        timeoutMs: LONG_TIMEOUT_MS,
      }),
    );
  }

  async push(
    repositoryPath: string,
    branch: string,
    target: Upstream,
    variables: GitVariables,
  ): Promise<void> {
    const remote = await this.pushUrlOf(repositoryPath, target.remote);
    // Pushing also updates the remote-tracking ref, a ref every worktree shares.
    await this.locked(repositoryPath, () =>
      this.process.output({
        folder: repositoryPath,
        gitArguments: [
          "push",
          "--quiet",
          "--",
          target.remote,
          `refs/heads/${branch}:refs/heads/${target.branch}`,
        ],
        reaches: { remote, operation: "push" },
        variables,
        timeoutMs: LONG_TIMEOUT_MS,
      }),
    );
  }

  async pushCommit(
    repositoryPath: string,
    commit: string,
    target: Upstream,
    variables: GitVariables,
  ): Promise<void> {
    const remote = await this.pushUrlOf(repositoryPath, target.remote);
    await this.locked(repositoryPath, () =>
      this.process.output({
        folder: repositoryPath,
        gitArguments: [
          "push",
          "--quiet",
          "--",
          target.remote,
          `${commit}:refs/heads/${target.branch}`,
        ],
        reaches: { remote, operation: "push" },
        variables,
        timeoutMs: LONG_TIMEOUT_MS,
      }),
    );
  }

  async deleteRemoteBranch(
    repositoryPath: string,
    target: Upstream,
    expected: string,
    variables: GitVariables,
  ): Promise<void> {
    const remote = await this.pushUrlOf(repositoryPath, target.remote);
    const ref = `refs/heads/${target.branch}`;
    await this.locked(repositoryPath, () =>
      this.process.output({
        folder: repositoryPath,
        gitArguments: [
          "push",
          "--quiet",
          `--force-with-lease=${ref}:${expected}`,
          "--",
          target.remote,
          `:${ref}`,
        ],
        reaches: { remote, operation: "delete branch" },
        variables,
        timeoutMs: LONG_TIMEOUT_MS,
      }),
    );
  }

  async writeCommit(
    repositoryPath: string,
    treeish: string,
    parents: readonly string[],
    message: string,
    variables: GitVariables,
  ): Promise<string> {
    const output = await this.process.output({
      folder: repositoryPath,
      gitArguments: [
        "commit-tree",
        `${treeish}^{tree}`,
        ...parents.flatMap((parent) => ["-p", parent]),
        "-F",
        "-",
      ],
      variables,
      input: message,
    });
    return output.trim();
  }

  async mergedTree(
    repositoryPath: string,
    one: string,
    other: string,
  ): Promise<string | undefined> {
    return this.mergedTreeOf(repositoryPath, one, other);
  }

  /** Where a push to `remote` goes: its push URL, `pushInsteadOf` applied, or else its URL. */
  private async pushUrlOf(repositoryPath: string, remote: string): Promise<string> {
    const pushUrl = await this.process.run({
      folder: repositoryPath,
      gitArguments: ["remote", "get-url", "--push", "--", remote],
    });
    // git refuses a name that is no configured remote, which then is a URL or path itself.
    return pushUrl.exitCode === 0 ? pushUrl.stdout.trim() : this.fetchUrlOf(repositoryPath, remote);
  }

  async addsNothing(repositoryPath: string, base: string, revision: string): Promise<boolean> {
    if (await this.contains(repositoryPath, base, revision)) return true;
    const [merged, baseTree] = await Promise.all([
      this.mergedTreeOf(repositoryPath, base, revision),
      this.process.output({
        folder: repositoryPath,
        gitArguments: ["rev-parse", "--verify", `${base}^{tree}`],
      }),
    ]);
    return merged === baseTree.trim();
  }

  async commitsNotIn(
    repositoryPath: string,
    tip: string,
    bases: readonly string[],
    limit: number,
  ): Promise<CommitsNotIn> {
    const excluded = bases.map((base) => `^${base}`);
    const [count, subjects] = await Promise.all([
      this.process.output({
        folder: repositoryPath,
        gitArguments: ["rev-list", "--count", tip, ...excluded, "--"],
      }),
      this.process.output({
        folder: repositoryPath,
        gitArguments: ["log", `--max-count=${limit}`, "--format=%s", tip, ...excluded, "--"],
      }),
    ]);
    return {
      count: Number(count.trim()),
      subjects: subjects.split("\n").filter((line) => line !== ""),
    };
  }

  async listCommitsNotIn(
    repositoryPath: string,
    tip: string,
    bases: readonly string[],
    limit: number,
  ): Promise<readonly ListedCommit[]> {
    const listed = await this.process.output({
      folder: repositoryPath,
      gitArguments: [
        "log",
        `--max-count=${limit}`,
        "--format=%H %s",
        tip,
        ...bases.map((base) => `^${base}`),
        "--",
      ],
    });
    return listed
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => {
        const space = line.indexOf(" ");
        return { commit: line.slice(0, space), subject: line.slice(space + 1) };
      });
  }

  async contains(repositoryPath: string, revision: string, ancestor: string): Promise<boolean> {
    const gitArguments = ["merge-base", "--is-ancestor", ancestor, revision];
    const result = await this.process.run({ folder: repositoryPath, gitArguments });
    // 1 is git's "no"; anything else is a failure, such as a revision it doesn't know.
    if (result.exitCode > 1) {
      throw new GitCommandFailed(gitArguments, result.exitCode, result.stderr.trim());
    }
    return result.exitCode === 0;
  }

  async conflictsOf(
    repositoryPath: string,
    base: string,
    branch: string,
  ): Promise<readonly string[]> {
    // `merge-tree --write-tree` (git 2.38) merges without a worktree: it writes the merged tree's
    // objects only, which git collects as garbage when nothing names them.
    const gitArguments = [
      "merge-tree",
      "--write-tree",
      "--name-only",
      "--no-messages",
      "-z",
      base,
      branch,
    ];
    const result = await this.process.run({ folder: repositoryPath, gitArguments });
    if (result.exitCode === 0) return [];
    if (result.exitCode > 1) {
      throw new GitCommandFailed(gitArguments, result.exitCode, result.stderr.trim());
    }
    // The merged tree's id, then each conflicted file.
    return nulSeparated(result.stdout).slice(1);
  }

  async exclusively<Result>(repositoryPath: string, work: () => Promise<Result>): Promise<Result> {
    return this.locked(repositoryPath, work);
  }

  async findCommit(repositoryPath: string, revision: string): Promise<string | undefined> {
    const result = await this.process.run({
      folder: repositoryPath,
      gitArguments: ["rev-parse", "--verify", "--quiet", `${revision}^{commit}`],
    });
    return result.exitCode === 0 ? result.stdout.trim() : undefined;
  }

  async setRef(repositoryPath: string, ref: string, commit: string): Promise<void> {
    // Refs are shared by every worktree.
    await this.locked(repositoryPath, () =>
      this.process.output({ folder: repositoryPath, gitArguments: ["update-ref", ref, commit] }),
    );
  }

  async createRef(repositoryPath: string, ref: string, commit: string): Promise<void> {
    // An empty old value makes git refuse a ref that is already there.
    await this.locked(repositoryPath, () =>
      this.process.output({
        folder: repositoryPath,
        gitArguments: ["update-ref", ref, commit, ""],
      }),
    );
  }

  async removeRef(repositoryPath: string, ref: string, expected: string): Promise<void> {
    await this.locked(repositoryPath, () =>
      this.process.output({
        folder: repositoryPath,
        gitArguments: ["update-ref", "-d", ref, expected],
      }),
    );
  }

  async moveRef(
    repositoryPath: string,
    ref: string,
    commit: string,
    expected: string,
  ): Promise<void> {
    await this.locked(repositoryPath, () =>
      this.process.output({
        folder: repositoryPath,
        gitArguments: ["update-ref", ref, commit, expected],
      }),
    );
  }

  async worktreeOf(repositoryPath: string, branch: string): Promise<string | undefined> {
    const listed = await this.process.output({
      folder: repositoryPath,
      gitArguments: ["worktree", "list", "--porcelain", "-z"],
    });
    // Each worktree is a `worktree <path>` field, then its others, such as `branch <ref>`,
    // normalized as every path compared with it is.
    let worktree: string | undefined;
    for (const field of nulSeparated(listed)) {
      if (field.startsWith("worktree ")) worktree = normalize(field.slice("worktree ".length));
      else if (field === `branch refs/heads/${branch}`) return worktree;
    }
    return undefined;
  }

  async checkedOutBranches(repositoryPath: string): Promise<ReadonlyMap<string, string>> {
    const listed = await this.process.output({
      folder: repositoryPath,
      gitArguments: ["worktree", "list", "--porcelain", "-z"],
    });
    const branches = new Map<string, string>();
    let worktree: string | undefined;
    for (const field of nulSeparated(listed)) {
      if (field.startsWith("worktree ")) worktree = normalize(field.slice("worktree ".length));
      else if (field.startsWith("branch refs/heads/") && worktree !== undefined) {
        branches.set(field.slice("branch refs/heads/".length), worktree);
      }
    }
    return branches;
  }

  async worktrees(repositoryPath: string): Promise<readonly ListedWorktree[]> {
    const listed = await this.process.output({
      folder: repositoryPath,
      gitArguments: ["worktree", "list", "--porcelain", "-z"],
    });
    // Each worktree is a `worktree <path>` field, then its others (`HEAD <commit>`,
    // `branch <ref>`, `detached`, `bare`, `locked`, `prunable`), ended by an empty field.
    const found: ListedWorktree[] = [];
    let current:
      { folder: string; commit?: string; branch?: string; detached: boolean } | undefined;
    const finish = (): void => {
      if (current === undefined) return;
      found.push({
        folder: current.folder,
        commit: current.commit,
        branch: current.branch,
        detached: current.detached,
      });
      current = undefined;
    };
    for (const field of listed.split("\0")) {
      if (field.startsWith("worktree ")) {
        finish();
        current = { folder: normalize(field.slice("worktree ".length)), detached: false };
      } else if (current === undefined) continue;
      else if (field.startsWith("HEAD ")) current.commit = field.slice("HEAD ".length);
      else if (field.startsWith("branch refs/heads/")) {
        current.branch = field.slice("branch refs/heads/".length);
      } else if (field === "detached") current.detached = true;
      else if (field === "") finish();
    }
    finish();
    // A repository without commits names HEAD as all zeros.
    return found.map((worktree) =>
      worktree.commit !== undefined && /^0+$/.test(worktree.commit)
        ? { ...worktree, commit: undefined, branch: undefined }
        : worktree,
    );
  }

  async refsUnder(repositoryPath: string, prefix: string): Promise<readonly NamedRef[]> {
    const output = await this.process.output({
      folder: repositoryPath,
      gitArguments: [
        "for-each-ref",
        "--sort=refname",
        "--format=%(refname)%00%(objectname)",
        "--",
        prefix,
      ],
    });
    return lines(output)
      .filter((line) => line !== "")
      .flatMap((line) => {
        const [ref, commit] = line.split("\0");
        return ref === undefined || commit === undefined ? [] : [{ ref, commit }];
      });
  }

  async isLocked(repositoryPath: string): Promise<boolean> {
    // The key `locked` takes, read without taking it.
    return this.locks.isHeld(await commonDirectory(this.process, repositoryPath));
  }

  async remoteHasBranch(
    repositoryPath: string,
    upstream: Upstream,
    variables: GitVariables,
  ): Promise<boolean> {
    const remote = await this.fetchUrlOf(repositoryPath, upstream.remote);
    // The whole ref, so `x` doesn't match a branch ending in `/x`.
    const output = await this.locked(repositoryPath, () =>
      this.process.output({
        folder: repositoryPath,
        gitArguments: [
          "ls-remote",
          "--heads",
          "--",
          upstream.remote,
          `refs/heads/${upstream.branch}`,
        ],
        reaches: { remote, operation: "list branches" },
        variables,
        timeoutMs: LONG_TIMEOUT_MS,
      }),
    );
    return output.trim() !== "";
  }

  async mergeBase(repositoryPath: string, one: string, other: string): Promise<string> {
    const output = await this.process.output({
      folder: repositoryPath,
      gitArguments: ["merge-base", one, other],
    });
    return output.trim();
  }

  async merge(
    worktreePath: string,
    revision: string,
    message: string,
    variables: GitVariables,
  ): Promise<MergeStart> {
    // A merge commit moves the branch's ref, which lives with the refs every worktree shares.
    return this.locked(worktreePath, async () => {
      // The same merge whatever the user's git config says: a merge commit of The Office's own
      // words, no stash, no hooks and no resolutions git recorded earlier.
      const gitArguments = [
        "merge",
        "--quiet",
        "--no-commit",
        "--no-ff",
        "--no-verify",
        "--no-autostash",
        "--no-rerere-autoupdate",
        revision,
      ];
      const result = await this.process.run({ folder: worktreePath, gitArguments, variables });
      if (result.exitCode === 0) {
        if (await isMerging(this.process, worktreePath))
          await commitStaged(this.process, worktreePath, message, variables);
        return { kind: "merged", commit: await commitOf(this.process, worktreePath, "HEAD") };
      }
      const conflictedFiles = await unmergedFiles(this.process, worktreePath);
      if (conflictedFiles.length > 0) return { kind: "conflicted", conflictedFiles };
      // Failed before merging anything, such as on a change a merge would overwrite.
      if (await isMerging(this.process, worktreePath)) {
        await this.process.run({
          folder: worktreePath,
          gitArguments: ["merge", "--abort"],
          variables,
        });
      }
      throw new GitCommandFailed(
        gitArguments,
        result.exitCode,
        `${result.stderr}\n${result.stdout}`.trim(),
      );
    });
  }

  async fastForward(
    worktreePath: string,
    revision: string,
    variables: GitVariables,
  ): Promise<void> {
    // Moving the branch's ref, which lives with the refs every worktree shares, as a merge does.
    await this.locked(worktreePath, async () => {
      await this.process.output({
        folder: worktreePath,
        gitArguments: ["merge", "--quiet", "--ff-only", "--no-verify", "--no-autostash", revision],
        variables,
      });
    });
  }

  async hasUncommittedChanges(worktreePath: string, variables: GitVariables): Promise<boolean> {
    const output = await this.process.output({
      folder: worktreePath,
      gitArguments: ["status", "--porcelain=v1"],
      variables,
    });
    return output.trim() !== "";
  }

  async mergeConflicts(worktreePath: string): Promise<readonly string[]> {
    return unmergedFiles(this.process, worktreePath);
  }

  async concludeMerge(
    worktreePath: string,
    message: string,
    variables: GitVariables,
  ): Promise<MergeConclusion> {
    return this.locked(worktreePath, async () => {
      if (!(await isMerging(this.process, worktreePath))) return { kind: "not-merging" };
      const files = await filesWithConflictMarkers(
        worktreePath,
        await unmergedFiles(this.process, worktreePath),
      );
      if (files.length > 0) return { kind: "markers-left", files };
      await this.process.output({
        folder: worktreePath,
        gitArguments: ["add", "--all"],
        variables,
      });
      await commitStaged(this.process, worktreePath, message, variables);
      return { kind: "committed", commit: await commitOf(this.process, worktreePath, "HEAD") };
    });
  }

  async abortMerge(worktreePath: string, variables: GitVariables): Promise<void> {
    await this.locked(worktreePath, async () => {
      if (!(await isMerging(this.process, worktreePath))) return;
      await this.process.output({
        folder: worktreePath,
        gitArguments: ["merge", "--abort"],
        variables,
      });
    });
  }

  async addWorktree(
    repositoryPath: string,
    worktree: NewWorktree,
    variables: GitVariables,
  ): Promise<void> {
    const [options, revision] = checkoutArguments(worktree.checkout);
    await this.locked(repositoryPath, () =>
      this.process.output({
        folder: repositoryPath,
        gitArguments: ["worktree", "add", "--quiet", ...options, "--", worktree.path, revision],
        variables,
        timeoutMs: LONG_TIMEOUT_MS,
      }),
    );
  }

  async checkoutDetached(
    worktreePath: string,
    commit: string,
    variables: GitVariables,
  ): Promise<void> {
    await this.locked(worktreePath, () =>
      this.process.output({
        folder: worktreePath,
        gitArguments: ["checkout", "--quiet", "--force", "--detach", commit],
        variables,
        timeoutMs: LONG_TIMEOUT_MS,
      }),
    );
  }

  async detachHead(worktreePath: string, variables: GitVariables): Promise<void> {
    await this.locked(worktreePath, () =>
      this.process.output({
        folder: worktreePath,
        gitArguments: ["checkout", "--quiet", "--detach"],
        variables,
      }),
    );
  }

  async checkoutKeepingChanges(
    worktreePath: string,
    branch: string,
    variables: GitVariables,
  ): Promise<void> {
    await this.locked(worktreePath, () =>
      this.process.output({
        folder: worktreePath,
        gitArguments: ["checkout", "--quiet", "--no-guess", branch, "--"],
        variables,
        timeoutMs: LONG_TIMEOUT_MS,
      }),
    );
  }

  async exportCommit(
    repositoryPath: string,
    commit: string,
    folder: string,
    variables: GitVariables,
    onlyFolder?: string,
  ): Promise<void> {
    if (onlyFolder !== undefined && !(await this.hasFolder(repositoryPath, commit, onlyFolder))) {
      await mkdir(folder, { recursive: true });
      return;
    }
    // An index of its own, so the repository's index and worktrees stay as they are; `--prefix`
    // writes every file of it under the folder, which takes no `.git` at all.
    const indexFolder = await mkdtemp(join(tmpdir(), "office-export-"));
    const withIndex = { ...variables, GIT_INDEX_FILE: join(indexFolder, "index") };
    try {
      await this.process.output({
        folder: repositoryPath,
        gitArguments:
          onlyFolder === undefined
            ? ["read-tree", commit]
            : // The folder's tree alone, read in at its own path.
              ["read-tree", `--prefix=${onlyFolder}/`, `${commit}:${onlyFolder}`],
        variables: withIndex,
        timeoutMs: LONG_TIMEOUT_MS,
      });
      await mkdir(folder, { recursive: true });
      await this.process.output({
        folder: repositoryPath,
        gitArguments: ["checkout-index", "--all", "--force", `--prefix=${folder}/`],
        variables: withIndex,
        timeoutMs: LONG_TIMEOUT_MS,
      });
    } finally {
      await rm(indexFolder, { recursive: true, force: true });
    }
  }

  /** Whether the commit has a folder (a tree) at the path. */
  private async hasFolder(repositoryPath: string, commit: string, path: string): Promise<boolean> {
    const output = await this.process.output({
      folder: repositoryPath,
      gitArguments: ["ls-tree", "-z", commit, "--", path],
    });
    // Each entry is `<mode> <type> <object>\t<path>`.
    return output.split("\0").some((entry) => entry.split(" ")[1] === "tree");
  }

  async removeWorktree(
    repositoryPath: string,
    worktreePath: string,
    variables: GitVariables,
  ): Promise<void> {
    if (await isInMainWorktree(this.process, worktreePath)) {
      throw new Error(`${worktreePath} is in a repository's own folder, not in a worktree.`);
    }
    // Node deletes the folder whatever it holds, which `git worktree remove` refuses for untracked
    // or changed files; git then forgets every worktree whose folder is gone.
    await rm(worktreePath, { recursive: true, force: true, maxRetries: REMOVE_RETRIES });
    await this.locked(repositoryPath, () =>
      this.process.output({
        folder: repositoryPath,
        gitArguments: ["worktree", "prune"],
        variables,
        timeoutMs: LONG_TIMEOUT_MS,
      }),
    );
  }

  async worktreeRecordPath(worktreePath: string, name: string): Promise<string> {
    const output = await this.process.output({
      folder: worktreePath,
      gitArguments: ["rev-parse", "--git-path", name],
    });
    // Relative to the worktree's folder when git keeps its records in it.
    return resolve(worktreePath, output.trim());
  }

  async worktreeGitOf(worktreePath: string): Promise<WorktreeGit> {
    const repositoryGitFolder = await this.repositoryGitFolderOf(worktreePath);
    return {
      repositoryGitFolder,
      worktreeGitFolder: await this.linkedGitFolderOf(repositoryGitFolder, worktreePath),
      autocrlf: await this.configValueOf(worktreePath, "core.autocrlf"),
    };
  }

  private async repositoryGitFolderOf(worktreePath: string): Promise<string> {
    const output = await this.process.output({
      folder: worktreePath,
      gitArguments: ["rev-parse", "--path-format=absolute", "--git-common-dir"],
    });
    return normalize(output.trim());
  }

  /**
   * The linked worktree's own git folder, `<git folder>/worktrees/<name>`, the one whose `gitdir`
   * record leads back to the worktree's `.git`, as `git worktree list` reads them; none for a main
   * checkout, whose `.git` is a folder. `git worktree list --porcelain` names no such folder.
   */
  private async linkedGitFolderOf(
    repositoryGitFolder: string,
    worktreePath: string,
  ): Promise<string | undefined> {
    const dotGit = await stat(join(worktreePath, ".git")).catch(() => undefined);
    if (dotGit === undefined || dotGit.isDirectory()) return undefined;
    const worktree = await realpath(worktreePath);
    const records = join(repositoryGitFolder, "worktrees");
    for (const name of await readdir(records).catch(() => [])) {
      const record = await readFile(join(records, name, "gitdir"), "utf8").catch(() => undefined);
      if (record === undefined) continue;
      const recorded = await realpath(dirname(record.trim())).catch(() => undefined);
      if (recorded === worktree) return join(records, name);
    }
    return undefined;
  }

  /** The value git reads for `key` in the folder, from every config it reads there; none when unset. */
  private async configValueOf(folder: string, key: string): Promise<string | undefined> {
    const { exitCode, stdout } = await this.process.run({
      folder,
      gitArguments: ["config", "--get", key],
    });
    return exitCode === 0 ? stdout.trim() : undefined;
  }

  async commit(
    worktreePath: string,
    message: string,
    variables: GitVariables,
  ): Promise<string | undefined> {
    // A commit moves the branch's ref, which lives with the refs every worktree shares.
    return this.locked(worktreePath, async () => {
      await this.process.output({
        folder: worktreePath,
        gitArguments: ["add", "--all"],
        variables,
      });
      const staged = await this.process.run({
        folder: worktreePath,
        gitArguments: ["diff", "--cached", "--quiet"],
        variables,
      });
      if (staged.exitCode === 0) return undefined;
      await commitStaged(this.process, worktreePath, message, variables);
      return commitOf(this.process, worktreePath, "HEAD");
    });
  }

  async uncommittedPathsUnder(
    worktreePath: string,
    folder: string,
    variables: GitVariables,
  ): Promise<readonly string[]> {
    const status = await this.process.output({
      folder: worktreePath,
      gitArguments: [
        "status",
        "--porcelain=v1",
        "-z",
        "--no-renames",
        "--untracked-files=all",
        "--",
        folder,
      ],
      variables,
    });
    // Each entry is `XY <path>`.
    return nulSeparated(status).map((entry) => entry.slice(3));
  }

  async commitFolder(
    worktreePath: string,
    folder: string,
    message: string,
    variables: GitVariables,
  ): Promise<string | undefined> {
    return this.locked(worktreePath, async () => {
      // Asked first: `add` refuses a folder neither there nor tracked.
      if ((await this.uncommittedPathsUnder(worktreePath, folder, variables)).length === 0) {
        return undefined;
      }
      await this.process.output({
        folder: worktreePath,
        gitArguments: ["add", "--all", "--", folder],
        variables,
      });
      // With paths, `commit` takes only theirs (`--only`): the index's other staged paths stay
      // staged and out of the commit.
      await this.process.output({
        folder: worktreePath,
        gitArguments: ["commit", "--quiet", "--no-verify", "--only", "--file", "-", "--", folder],
        variables,
        input: message,
      });
      return commitOf(this.process, worktreePath, "HEAD");
    });
  }

  async restoreFolder(
    worktreePath: string,
    folder: string,
    variables: GitVariables,
  ): Promise<readonly string[]> {
    return this.locked(worktreePath, async () => {
      const paths = await this.uncommittedPathsUnder(worktreePath, folder, variables);
      if (paths.length === 0) return paths;
      // The index first, so a path staged but not at HEAD becomes untracked and goes with clean.
      await this.process.output({
        folder: worktreePath,
        gitArguments: ["reset", "--quiet", "HEAD", "--", folder],
        variables,
      });
      // `checkout` refuses a folder with no tracked file.
      const tracked = await this.process.output({
        folder: worktreePath,
        gitArguments: ["ls-files", "-z", "--", folder],
        variables,
      });
      if (nulSeparated(tracked).length > 0) {
        await this.process.output({
          folder: worktreePath,
          gitArguments: ["checkout", "--quiet", "--", folder],
          variables,
        });
      }
      // Without -x, so ignored files stay.
      await this.process.output({
        folder: worktreePath,
        gitArguments: ["clean", "--quiet", "-f", "-d", "--", folder],
        variables,
      });
      return paths;
    });
  }

  async committedPaths(worktreePath: string, commit: string): Promise<readonly string[]> {
    const secondParent = await this.process.run({
      folder: worktreePath,
      gitArguments: ["rev-parse", "--verify", "--quiet", `${commit}^2`],
    });
    if (secondParent.exitCode === 0) {
      // A combined diff names only the paths that differ from every parent: what the merge's own
      // resolution changed, never what either side brought in.
      const names = await this.process.output({
        folder: worktreePath,
        gitArguments: ["diff-tree", "-c", "-r", "--name-only", "--no-commit-id", "-z", commit],
      });
      return nulSeparated(names);
    }
    const numstat = await this.process.output({
      folder: worktreePath,
      gitArguments: ["diff", ...DIFF_OPTIONS, "--numstat", "-z", `${commit}^1`, commit, "--"],
    });
    return changedFiles(numstat, new Set()).flatMap(({ path, previousPath }) =>
      previousPath === undefined ? [path] : [previousPath, path],
    );
  }

  async head(worktreePath: string): Promise<Head> {
    const commit = await commitOf(this.process, worktreePath, "HEAD");
    const symbolicRef = await this.process.run({
      folder: worktreePath,
      gitArguments: ["symbolic-ref", "--quiet", "--short", "HEAD"],
    });
    return { commit, branch: symbolicRef.exitCode === 0 ? symbolicRef.stdout.trim() : undefined };
  }

  async stageOnto(
    worktreePath: string,
    commit: string,
    variables: GitVariables,
  ): Promise<string | undefined> {
    return this.locked(worktreePath, async () => {
      await this.moveHead(worktreePath, commit);
      // The index as `commit` has it, so nothing staged or committed since counts by itself.
      await this.process.output({
        folder: worktreePath,
        gitArguments: ["reset", "--quiet"],
        variables,
        timeoutMs: LONG_TIMEOUT_MS,
      });
      await this.process.output({
        folder: worktreePath,
        gitArguments: ["add", "--all"],
        variables,
        timeoutMs: LONG_TIMEOUT_MS,
      });
      const staged = await this.process.run({
        folder: worktreePath,
        gitArguments: ["diff", "--cached", "--quiet", "--ignore-submodules=none"],
        variables,
      });
      if (staged.exitCode === 0) return undefined;
      const tree = await this.process.output({
        folder: worktreePath,
        gitArguments: ["write-tree"],
        variables,
      });
      return tree.trim();
    });
  }

  async moveDetachedHead(worktreePath: string, commit: string): Promise<void> {
    await this.locked(worktreePath, () => this.moveHead(worktreePath, commit));
  }

  /** `--no-deref` moves HEAD itself, never a branch it may name. */
  private async moveHead(worktreePath: string, commit: string): Promise<void> {
    await this.process.output({
      folder: worktreePath,
      gitArguments: ["update-ref", "--no-deref", "HEAD", commit],
    });
  }

  async pathsBetween(repositoryPath: string, from: string, to: string): Promise<readonly string[]> {
    // Without rename detection a rename is its old path deleted and its new one added.
    const names = await this.process.output({
      folder: repositoryPath,
      gitArguments: [
        "diff",
        "--no-renames",
        "--ignore-submodules=none",
        "--name-only",
        "-z",
        from,
        to,
        "--",
      ],
    });
    return nulSeparated(names);
  }

  async changesBetween(repositoryPath: string, from: string, to: string): Promise<BranchChanges> {
    return this.changesOf(repositoryPath, [from, to]);
  }

  async diffSummary(
    folder: string,
    bases: readonly string[],
    revision: string,
    forkPoints?: readonly string[],
  ): Promise<string> {
    const output = await this.process.output({
      folder,
      gitArguments: [
        "diff",
        ...DIFF_OPTIONS,
        `--stat=${DIFF_SUMMARY_WIDTH}`,
        `--stat-count=${DIFF_SUMMARY_FILES}`,
        ...(await this.sinceForked(folder, bases, revision, forkPoints)),
        "--",
      ],
    });
    return output.trimEnd();
  }

  async branchChanges(
    repositoryPath: string,
    bases: readonly string[],
    branch: string,
    forkPoints?: readonly string[],
  ): Promise<BranchChanges> {
    const revision = branch.startsWith("refs/") ? branch : `refs/heads/${branch}`;
    return this.changesOf(
      repositoryPath,
      await this.sinceForked(repositoryPath, bases, revision, forkPoints),
    );
  }

  /** The files, line counts and diff of what `diff` compares given `range`. */
  private async changesOf(
    repositoryPath: string,
    range: readonly string[],
  ): Promise<BranchChanges> {
    const [numbers, deleted, diff] = await Promise.all([
      this.process.output({
        folder: repositoryPath,
        gitArguments: ["diff", ...DIFF_OPTIONS, "--numstat", "-z", ...range, "--"],
      }),
      // The numstat doesn't say a file was deleted.
      this.process.output({
        folder: repositoryPath,
        gitArguments: [
          "diff",
          ...DIFF_OPTIONS,
          "--diff-filter=D",
          "--name-only",
          "-z",
          ...range,
          "--",
        ],
      }),
      this.process.output({
        folder: repositoryPath,
        gitArguments: ["diff", ...DIFF_OPTIONS, ...range, "--"],
      }),
    ]);
    return { files: changedFiles(numbers, new Set(nulSeparated(deleted))), ...cutDiff(diff) };
  }

  /**
   * What `diff` compares to show the revision's own changes. With one base, `base...revision`,
   * which diffs from where the revision forked from it, so the base's own later commits stay out.
   * With two, from the newer of the two fork points, or, when neither holds the other, from the
   * two merged, since the revision took in both; a merge of them that conflicts diffs from the
   * first's. From the `forkPoints` instead, when given.
   */
  private async sinceForked(
    folder: string,
    bases: readonly string[],
    revision: string,
    forkPoints: readonly string[] | undefined,
  ): Promise<readonly string[]> {
    const [first, second] = forkPoints ?? bases;
    if (first === undefined) throw new Error("A diff needs a base to start from.");
    if (second === undefined) return [`${first}...${revision}`];
    const [firstForked, secondForked] = await Promise.all([
      this.mergeBase(folder, first, revision),
      this.mergeBase(folder, second, revision),
    ]);
    if (await this.contains(folder, firstForked, secondForked)) return [firstForked, revision];
    if (await this.contains(folder, secondForked, firstForked)) return [secondForked, revision];
    return [(await this.mergedTreeOf(folder, firstForked, secondForked)) ?? firstForked, revision];
  }

  /** The tree a clean merge of two commits makes, written to git's objects only; undefined on a conflict. */
  private async mergedTreeOf(
    folder: string,
    one: string,
    other: string,
  ): Promise<string | undefined> {
    const gitArguments = ["merge-tree", "--write-tree", "--no-messages", one, other];
    const result = await this.process.run({ folder, gitArguments });
    if (result.exitCode === 1) return undefined;
    if (result.exitCode !== 0) {
      throw new GitCommandFailed(gitArguments, result.exitCode, result.stderr.trim());
    }
    return result.stdout.trim();
  }

  async restore(worktreePath: string, variables: GitVariables): Promise<readonly string[]> {
    const changed = await this.process.output({
      folder: worktreePath,
      gitArguments: ["diff", "--name-only", "-z", "HEAD"],
      variables,
    });
    const paths = nulSeparated(changed);
    if (paths.length > 0) {
      await this.process.output({
        folder: worktreePath,
        gitArguments: ["reset", "--quiet", "--hard", "HEAD"],
        variables,
      });
    }
    return paths;
  }

  async untracked(worktreePath: string, variables: GitVariables): Promise<readonly string[]> {
    const listed = await this.process.output({
      folder: worktreePath,
      gitArguments: ["ls-files", "--others", "--exclude-standard", "-z"],
      variables,
    });
    return nulSeparated(listed);
  }

  async discard(worktreePath: string, variables: GitVariables): Promise<readonly string[]> {
    const status = await this.process.output({
      folder: worktreePath,
      gitArguments: ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"],
      variables,
    });
    // Each entry is `XY <path>`.
    const paths = nulSeparated(status).map((entry) => entry.slice(3));
    if (paths.length > 0) {
      await this.process.output({
        folder: worktreePath,
        gitArguments: ["reset", "--quiet", "--hard", "HEAD"],
        variables,
      });
      // Without -x, so ignored files such as installed dependencies stay.
      await this.process.output({
        folder: worktreePath,
        gitArguments: ["clean", "--quiet", "-f", "-d"],
        variables,
      });
    }
    return paths;
  }

  async ignoredFiles(worktreePath: string, variables: GitVariables): Promise<readonly string[]> {
    const listed = await this.process.output({
      folder: worktreePath,
      // Without --directory, so a folder ignored whole still lists its files.
      gitArguments: ["ls-files", "--others", "--ignored", "--exclude-standard", "-z"],
      variables,
      timeoutMs: LONG_TIMEOUT_MS,
    });
    return nulSeparated(listed);
  }

  async clean(
    worktreePath: string,
    { ignoredToo }: { readonly ignoredToo: boolean },
    variables: GitVariables,
  ): Promise<void> {
    await this.process.output({
      folder: worktreePath,
      // Twice -f takes repositories of their own inside, which once leaves.
      gitArguments: ["clean", "--quiet", "-ffd", ...(ignoredToo ? ["-x"] : [])],
      variables,
      timeoutMs: LONG_TIMEOUT_MS,
    });
  }

  private async locked<Result>(folder: string, work: () => Promise<Result>): Promise<Result> {
    return this.locks.run(await commonDirectory(this.process, folder), work);
  }
}

/**
 * Commits what is staged, a merge in progress included. The message goes through standard input,
 * so its length and characters never meet the command line's limits. --no-verify: the Project's
 * commit hooks are its own tooling, which The Office runs as Stages.
 */
async function commitStaged(
  git: GitProcess,
  worktreePath: string,
  message: string,
  variables: GitVariables,
): Promise<void> {
  await git.output({
    folder: worktreePath,
    gitArguments: ["commit", "--quiet", "--no-verify", "--file", "-"],
    variables,
    input: message,
  });
}

/** Whether the worktree has a merge in progress. */
async function isMerging(git: GitProcess, worktreePath: string): Promise<boolean> {
  const result = await git.run({
    folder: worktreePath,
    gitArguments: ["rev-parse", "--verify", "--quiet", "MERGE_HEAD^{commit}"],
  });
  return result.exitCode === 0;
}

/** The files git's records hold as conflicted, which stay so until they are staged. */
async function unmergedFiles(git: GitProcess, worktreePath: string): Promise<readonly string[]> {
  const output = await git.output({
    folder: worktreePath,
    gitArguments: ["diff", "--name-only", "--diff-filter=U", "-z"],
  });
  return nulSeparated(output);
}

/**
 * A line git writes around a conflict: the start of ours, the base's part of a three-way one, the
 * end of theirs. Its `=======` in between is left out, as a Markdown heading may underline so.
 */
const CONFLICT_MARKER = /^(?:<{7}|\|{7}|>{7})(?: |\r?$)/m;

/** Which of `files` still hold a conflict marker; a file deleted to resolve it holds none. */
async function filesWithConflictMarkers(
  worktreePath: string,
  files: readonly string[],
): Promise<readonly string[]> {
  const marked = await Promise.all(
    files.map(async (file) => {
      const content = await readFile(resolve(worktreePath, file), "utf8").catch(
        (error: unknown) => {
          if (isMissing(error)) return "";
          throw error;
        },
      );
      return CONFLICT_MARKER.test(content);
    }),
  );
  return files.filter((_file, index) => marked[index]);
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** The options and the revision `git worktree add` takes for a checkout. */
function checkoutArguments(checkout: WorktreeCheckout): [readonly string[], string] {
  switch (checkout.kind) {
    case "new-branch":
      return [["--no-track", "-b", checkout.branch], checkout.startPoint];
    case "branch":
      return [[], checkout.branch];
    case "detached":
      return [["--detach"], checkout.startPoint];
  }
}

/**
 * Whether the folder is a repository's own working tree or inside it, where the git directory is
 * the one every worktree shares. A leftover folder git no longer knows is in none.
 */
async function isInMainWorktree(git: GitProcess, folder: string): Promise<boolean> {
  const result = await git.run({
    folder,
    gitArguments: ["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"],
  });
  const [ownDirectory, sharedDirectory] = lines(result.stdout.trim());
  return result.exitCode === 0 && ownDirectory === sharedDirectory;
}

/**
 * The git directory every worktree of the folder's repository shares, named alike from each of
 * them: git names it relative to the main checkout and absolute from a worktree.
 */
async function commonDirectory(git: GitProcess, folder: string): Promise<string> {
  const output = await git.output({
    folder,
    gitArguments: ["rev-parse", "--path-format=absolute", "--git-common-dir"],
  });
  return realpath(output.trim());
}

/**
 * The files of `git diff --numstat -z`: `<added>\t<removed>\t<path>` each, or for a rename
 * `<added>\t<removed>\t` followed by the old and the new path; a binary file counts `-` lines.
 */
function changedFiles(numstat: string, deletedPaths: ReadonlySet<string>): ChangedFile[] {
  const fields = numstat.split("\0");
  const files: ChangedFile[] = [];
  for (let index = 0; index < fields.length; index += 1) {
    const [added, removed, path] = (fields[index] ?? "").split("\t");
    if (added === undefined || removed === undefined || path === undefined) continue;
    const lineCounts =
      added === "-" ? undefined : { added: Number(added), removed: Number(removed) };
    if (path !== "") {
      files.push({
        path,
        previousPath: undefined,
        lines: lineCounts,
        deleted: deletedPaths.has(path),
      });
      continue;
    }
    const previousPath = fields[index + 1] ?? "";
    const renamedTo = fields[index + 2] ?? "";
    index += 2;
    files.push({ path: renamedTo, previousPath, lines: lineCounts, deleted: false });
  }
  return files;
}

/** The diff, cut after its last whole line within the limit when it is longer. */
function cutDiff(diff: string): Pick<BranchChanges, "diff" | "diffCut"> {
  if (diff.length <= DIFF_LIMIT_CHARACTERS) return { diff, diffCut: false };
  const lastLineEnd = diff.lastIndexOf("\n", DIFF_LIMIT_CHARACTERS - 1);
  return { diff: diff.slice(0, lastLineEnd + 1), diffCut: true };
}

function trackingRefOf(upstream: Upstream): string {
  return `refs/remotes/${upstream.remote}/${upstream.branch}`;
}

async function commitOf(git: GitProcess, folder: string, revision: string): Promise<string> {
  const output = await git.output({
    folder,
    gitArguments: ["rev-parse", "--verify", `${revision}^{commit}`],
  });
  return output.trim();
}

function lines(text: string): string[] {
  return text.split(/\r?\n/);
}

function firstLine(text: string): string {
  return lines(text.trim())[0] ?? "";
}

function nulSeparated(output: string): string[] {
  return output.split("\0").filter((entry) => entry !== "");
}
