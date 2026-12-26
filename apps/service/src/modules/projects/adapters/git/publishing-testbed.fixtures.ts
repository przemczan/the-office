import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { externalCallsForTests } from "../../../../platform/external-calls/external-calls.fixtures.js";
import { officeIdentityForTests } from "../../../office-identity/index.fixtures.js";
import { EventBus } from "../../../../platform/events/event-bus.js";
import type { DomainEvent } from "../../../../platform/events/domain-event.js";
import { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";
import { OfficeTestInstance } from "../../../../platform/test-instance/office-test-instance.js";
import { CommandLineGit } from "./command-line-git.js";
import { serviceVariables } from "./command-line-git.fixtures.js";
import { RepositoryLocks } from "./repository-locks.js";
import {
  createTemporaryRepository,
  gitIn,
  type TemporaryRepository,
} from "./temporary-repository.fixtures.js";
import { ShellCommandRunner } from "../shell/shell-command-runner.js";
import type { Project, PublishingMode } from "../../domain/project.js";
import { aProject } from "../../domain/project.fixtures.js";
import type { CommitMessage } from "../../domain/publication.js";
import { IssueFixes } from "../../application/issue-fixes.js";
import { IssueTasks } from "../../application/issue-tasks.js";
import { IssueLinkRepositoryForTests } from "../../ports/issue-link-repository.fixtures.js";
import type { ManualWorkflow } from "../../domain/manual-workflow.js";
import type { PullRequestStatus } from "../../domain/pull-request.js";
import {
  CodeHost,
  CodeHostRefused,
  type CiRunOnHost,
  type FailedJobOnHost,
  type IssueOnHost,
  type FoundIssueOnHost,
  type MergedOnHost,
  type MergeMethodsOnHost,
  type OpenedPullRequest,
  type PullRequestOnHost,
  type PullRequestRequest,
  type RefsOnHost,
  type RepositoryOnHost,
} from "../../ports/code-host.js";
import { PullRequestRepositoryForTests } from "../../ports/pull-request-repository.fixtures.js";
import { CodeHosts } from "../../application/code-hosts.js";
import { ProjectCommandRunner } from "../../application/project-command-runner.js";
import { BranchPublishing } from "../../application/branch-publishing.js";
import { Publishing } from "../../application/publishing.js";
import { PublishSteps } from "../../application/publish-steps.js";
import { TargetBranchCheckouts } from "../../application/target-branch-checkouts.js";
import { Worktrees } from "../../application/worktrees.js";
import { taskCommandsOver } from "../../application/task-command-runner.fixtures.js";
import { TaskBasesForTests } from "../../application/task-bases.fixtures.js";

/** Several real git commands a test, slower while every test file runs at once. */
export const PUBLISHING_TEST = { timeout: 30_000 } as const;

export const commitMessage: CommitMessage = {
  subject: "Rename a device",
  body: "Adds a rename dialog to the device page.",
  whole: "Rename a device\n\nAdds a rename dialog to the device page.",
  written: true,
};

/**
 * A code host in memory, reaching every remote: each request opens a pull request, unless a test
 * refuses, blocks or holds it. Publishing's tests read none back.
 */
export class CodeHostForTests extends CodeHost {
  readonly name = "the test's code host";
  readonly signInWords = "Sign in to the test's code host";
  readonly requests: PullRequestRequest[] = [];
  readonly askedWhy: string[] = [];
  refusal: string | undefined = undefined;
  /** Why no pull request can be opened, asked before the push. */
  blocker: string | undefined = undefined;
  /** Set while the next request waits until the test lets it go on. */
  held: Promise<void> | undefined = undefined;
  /**
   * Whether a request for a branch and base that an earlier one opened finds that pull request
   * again, as GitHub's does while it is open; one with another base opens a new one.
   */
  reusesOpen = false;
  /** The commit each merged pull request's merge made, by its number; any other can't be read. */
  readonly mergeCommits = new Map<number, string>();

  async whyCannotOpen(remoteUrl: string): Promise<string | undefined> {
    this.askedWhy.push(remoteUrl);
    return this.blocker;
  }

  reaches(): boolean {
    return true;
  }

  repositoryOf(): RepositoryOnHost | undefined {
    return undefined;
  }

  async open(request: PullRequestRequest): Promise<OpenedPullRequest> {
    this.requests.push(request);
    await this.held;
    if (this.refusal) throw new CodeHostRefused(this.refusal);
    const earlier = this.reusesOpen
      ? this.requests.findIndex(
          (each) =>
            each.remoteUrl === request.remoteUrl &&
            each.branch === request.branch &&
            each.baseBranch === request.baseBranch,
        )
      : -1;
    const number = earlier >= 0 ? earlier + 1 : this.requests.length;
    return { number, url: `https://github.com/notnullsoft/admin/pull/${number}` };
  }

  whyCannotRead(): Promise<string | undefined> {
    return Promise.resolve(undefined);
  }

  openPullRequests(): Promise<readonly PullRequestOnHost[]> {
    return Promise.resolve([]);
  }

  pullRequestStatus(): Promise<PullRequestStatus> {
    return Promise.reject(new CodeHostRefused("Publishing reads no pull request."));
  }

  mergeCommitOf(_: string, number: number): Promise<string | undefined> {
    const commit = this.mergeCommits.get(number);
    return commit === undefined
      ? Promise.reject(new CodeHostRefused(`Pull request #${number} can't be read.`))
      : Promise.resolve(commit);
  }

  failedJobs(): Promise<readonly FailedJobOnHost[]> {
    return Promise.resolve([]);
  }

  jobLog(): Promise<string> {
    return Promise.reject(new Error("No log is read here."));
  }

  tagCommit(): Promise<string | undefined> {
    return Promise.resolve(undefined);
  }

  recentRuns(): Promise<readonly CiRunOnHost[]> {
    return Promise.resolve([]);
  }

  rerun(): Promise<void> {
    return Promise.reject(new CodeHostRefused("Publishing re-runs no CI run."));
  }

  manualWorkflows(): Promise<readonly ManualWorkflow[]> {
    return Promise.resolve([]);
  }

  refs(): Promise<RefsOnHost> {
    return Promise.resolve({ branches: [], tags: [] });
  }

  startWorkflow(): Promise<void> {
    return Promise.reject(new CodeHostRefused("Publishing starts no Workflow."));
  }

  runsStartedByHand(): Promise<readonly CiRunOnHost[]> {
    return Promise.resolve([]);
  }

  ciRun(): Promise<CiRunOnHost | undefined> {
    return Promise.resolve(undefined);
  }

  workflowRunsUrl(): string | undefined {
    return undefined;
  }

  commitUrl(): string | undefined {
    return undefined;
  }

  openIssues(): Promise<readonly IssueOnHost[]> {
    return Promise.resolve([]);
  }

  issue(): Promise<FoundIssueOnHost | undefined> {
    return Promise.resolve(undefined);
  }

  commentOnIssue(): Promise<void> {
    return Promise.resolve();
  }

  closeIssue(): Promise<void> {
    return Promise.resolve();
  }

  reopenIssue(): Promise<void> {
    return Promise.resolve();
  }

  mergeMethods(): Promise<MergeMethodsOnHost> {
    return Promise.reject(new CodeHostRefused("Publishing merges no pull request."));
  }

  merge(): Promise<MergedOnHost> {
    return Promise.reject(new CodeHostRefused("Publishing merges no pull request."));
  }

  close(): Promise<void> {
    return Promise.reject(new CodeHostRefused("Publishing closes no pull request."));
  }

  /** Forgets every request and opens each pull request again. */
  reset(): void {
    this.requests.length = 0;
    this.askedWhy.length = 0;
    this.refusal = undefined;
    this.blocker = undefined;
    this.held = undefined;
    this.reusesOpen = false;
    this.mergeCommits.clear();
  }
}

/**
 * Publishing with real git on a temporary repository whose main tracks its origin's, which is a
 * bare repository, and GitHub in memory.
 */
export class PublishingTestbed {
  private tasks = 0;

  private constructor(
    readonly repository: TemporaryRepository,
    /** In the repository's folder, so the repository is the user's own checkout, outside it. */
    readonly officeData: OfficeDataDirectory,
    readonly targetCheckouts: TargetBranchCheckouts,
    readonly git: CommandLineGit,
    readonly worktrees: Worktrees,
    readonly pullRequests: CodeHostForTests,
    readonly publishing: Publishing,
    readonly taskBases: TaskBasesForTests,
    /** The pull requests Publish recorded. */
    readonly records: PullRequestRepositoryForTests,
    /** Every event Publishing published, in order. */
    readonly published: DomainEvent[],
    /** The issues the Tasks were imported from, which Publish names with `Fixes #n`. */
    readonly issueLinks: IssueLinkRepositoryForTests,
    /** Where a Publishing Task's Initiative's Tasks are looked up: register a lookup to name them. */
    readonly issueTasks: IssueTasks,
  ) {}

  /** `testInstance` runs it as a test instance of The Office would (`OFFICE_TEST_INSTANCE=true`). */
  static async create({ testInstance = false } = {}): Promise<PublishingTestbed> {
    const repository = await createTemporaryRepository();
    gitIn(repository.path, "fetch", "--quiet", "origin");
    gitIn(repository.path, "branch", "--quiet", "--set-upstream-to=origin/main", "main");
    const git = new CommandLineGit(
      new RepositoryLocks(),
      officeIdentityForTests(),
      externalCallsForTests(),
    );
    const commands = new ProjectCommandRunner(new ShellCommandRunner());
    const taskBases = new TaskBasesForTests(git);
    const officeData = new OfficeDataDirectory(join(repository.folder, "office-data"));
    const worktrees = new Worktrees(
      git,
      commands,
      taskCommandsOver(commands, git),
      officeData,
      taskBases,
    );
    const targetCheckouts = new TargetBranchCheckouts(git, worktrees, officeData);
    const pullRequests = new CodeHostForTests();
    const records = new PullRequestRepositoryForTests();
    const events = new EventBus();
    const published: DomainEvent[] = [];
    events.subscribeToEveryEvent((event) => void published.push(event));
    const issueLinks = new IssueLinkRepositoryForTests();
    const issueTasks = new IssueTasks();
    const switchedOn = new OfficeTestInstance(testInstance);
    const codeHosts = new CodeHosts([pullRequests], switchedOn);
    const steps = new PublishSteps(git, worktrees, records, events, switchedOn);
    const publishing = new Publishing(
      git,
      codeHosts,
      commands,
      worktrees,
      taskBases,
      events,
      new IssueFixes(issueLinks, git, issueTasks),
      steps,
      new BranchPublishing(git, codeHosts, commands, worktrees, taskBases, steps, targetCheckouts),
      switchedOn,
    );
    return new PublishingTestbed(
      repository,
      officeData,
      targetCheckouts,
      git,
      worktrees,
      pullRequests,
      publishing,
      taskBases,
      records,
      published,
      issueLinks,
      issueTasks,
    );
  }

  /** How many Tasks it has made; part of each Task's id. */
  get taskCount(): number {
    return this.tasks;
  }

  aProjectPublishingBy(publishingMode: PublishingMode): Project {
    return aProject({ path: this.repository.path, publishingMode });
  }

  pullRequestProject(): Project {
    return this.aProjectPublishingBy("push-and-pull-request");
  }

  mergingProject(): Project {
    return this.aProjectPublishingBy("merge");
  }

  /**
   * A Task whose branch, made at the fetched main, or at its Initiative's branch when given one,
   * holds one commit adding `file`.
   */
  async aTaskWithACommit(
    project: Project,
    file = `task-${this.tasks + 1}.txt`,
    initiativeBranch?: string,
  ): Promise<{ taskId: string; branch: string; commit: string }> {
    this.tasks += 1;
    const taskId = `task-${this.tasks}`;
    if (initiativeBranch !== undefined)
      this.taskBases.initiativeBranches.set(taskId, initiativeBranch);
    const worktree = await this.worktrees.open(project, taskId);
    await writeFile(join(worktree.path, file), "from the Task\n");
    const commit = await this.git.commit(worktree.path, `Add ${file}`, serviceVariables);
    if (!commit) throw new Error("The Task's commit committed nothing.");
    return { taskId, branch: worktree.branch, commit };
  }

  /**
   * Makes the Initiative's branch `initiative/<shortName>` at the origin's main, as Confirm does,
   * and pushes it there too when `pushed`, as its first Publish would.
   */
  anInitiativeBranch(shortName: string, { pushed = false } = {}): string {
    const branch = `initiative/${shortName}`;
    gitIn(this.repository.path, "fetch", "--quiet", "origin");
    gitIn(this.repository.path, "branch", branch, "origin/main");
    if (pushed) gitIn(this.repository.path, "push", "--quiet", "origin", branch);
    return branch;
  }

  /** The commit the local `branch` names; undefined when there is no such branch. */
  localCommitOf(branch: string): string | undefined {
    try {
      return gitIn(
        this.repository.path,
        "rev-parse",
        "--verify",
        "--quiet",
        `refs/heads/${branch}`,
      );
    } catch {
      return undefined;
    }
  }

  /** The URL git resolves for the origin, which the pull request is asked of. */
  originUrl(): Promise<string> {
    return this.git.fetchUrlOf(this.repository.path, "origin");
  }

  /** The commit the origin's `branch` names; undefined when the origin has no such branch. */
  originCommitOf(branch: string): string | undefined {
    try {
      return gitIn(
        this.repository.originPath,
        "rev-parse",
        "--verify",
        "--quiet",
        `refs/heads/${branch}`,
      );
    } catch {
      return undefined;
    }
  }

  remove(): Promise<void> {
    return this.repository.remove();
  }
}
