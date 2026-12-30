import { Injectable } from "@nestjs/common";
import {
  GitHubAccessFailed,
  GitHubIssues,
  GitHubPullRequests,
  type DispatchInput,
  type DispatchInputType,
  type IssueOnGitHub,
  type ManualWorkflowOnGitHub,
  NotSignedInWithGitHub,
  PullRequestChangedOnGitHub,
  PullRequestNotChanged,
  PullRequestNotOpened,
} from "../../../github/index.js";
import type { CiRunJobs } from "../../domain/ci-run.js";
import type {
  ManualWorkflow,
  WorkflowInput,
  WorkflowInputKind,
} from "../../domain/manual-workflow.js";
import type { PullRequestStatus } from "../../domain/pull-request.js";
import {
  CodeHost,
  CodeHostChangedSince,
  CodeHostRefused,
  type CiRunOnHost,
  type FailedJobOnHost,
  type FoundIssueOnHost,
  type IssueListing,
  type IssueOnHost,
  type MergedOnHost,
  type MergeMethodsOnHost,
  type MergeRequest,
  type OpenedPullRequest,
  type PullRequestOnHost,
  type PullRequestRequest,
  type RefsOnHost,
  type RunsStartedByHandQuery,
  type WorkflowStartRequest,
  type RepositoryOnHost,
} from "../../ports/code-host.js";

/**
 * GitHub as a code host: pull requests opened and read, Actions runs listed and re-run, their failed
 * jobs and logs read, workflows started by hand, and issues listed, read, commented on and closed
 * as not planned, by the github module through GitHub's REST API as the signed-in user. Its
 * failures become CodeHostRefused in the github module's words.
 */
@Injectable()
export class GitHubCodeHost extends CodeHost {
  readonly name = "GitHub";
  readonly signInWords = "Sign in with GitHub in Settings › Office identity";

  constructor(
    private readonly gitHub: GitHubPullRequests,
    private readonly issues: GitHubIssues,
  ) {
    super();
  }

  override forRound(): CodeHost {
    const access = this.gitHub.accessForRound();
    return new GitHubCodeHost(this.gitHub.forRound(access), this.issues.forRound(access));
  }

  reaches(remoteUrl: string): boolean {
    return this.gitHub.reaches(remoteUrl);
  }

  repositoryOf(remoteUrl: string): RepositoryOnHost | undefined {
    return this.gitHub.repositoryOf(remoteUrl);
  }

  whyCannotOpen(remoteUrl: string): Promise<string | undefined> {
    return this.gitHub.whyCannotOpen(remoteUrl);
  }

  open({
    remoteUrl,
    baseBranch,
    branch,
    title,
    body,
  }: PullRequestRequest): Promise<OpenedPullRequest> {
    return refusing(this.gitHub.open({ remoteUrl, base: baseBranch, head: branch, title, body }));
  }

  whyCannotRead(remoteUrl: string): Promise<string | undefined> {
    return this.gitHub.whyCannotRead(remoteUrl);
  }

  openPullRequests(remoteUrl: string): Promise<readonly PullRequestOnHost[]> {
    return refusing(this.gitHub.openPullRequests(remoteUrl));
  }

  pullRequestStatus(remoteUrl: string, number: number): Promise<PullRequestStatus> {
    return refusing(this.gitHub.status(remoteUrl, number));
  }

  mergeCommitOf(remoteUrl: string, number: number): Promise<string | undefined> {
    return refusing(this.gitHub.mergeCommitOf(remoteUrl, number));
  }

  recentRuns(remoteUrl: string, count: number): Promise<readonly CiRunOnHost[]> {
    return refusing(this.gitHub.recentRuns(remoteUrl, count));
  }

  rerun(remoteUrl: string, runId: number, jobs: CiRunJobs): Promise<void> {
    return refusing(this.gitHub.rerun(remoteUrl, runId, jobs === "failed"));
  }

  async manualWorkflows(remoteUrl: string, ref: string): Promise<readonly ManualWorkflow[]> {
    return (await refusing(this.gitHub.manualWorkflows(remoteUrl, ref))).map(toManualWorkflow);
  }

  refs(remoteUrl: string): Promise<RefsOnHost> {
    return refusing(this.gitHub.refs(remoteUrl));
  }

  startWorkflow(
    remoteUrl: string,
    { workflowId, ref, inputs }: WorkflowStartRequest,
  ): Promise<void> {
    return refusing(this.gitHub.startWorkflow(remoteUrl, { file: workflowId, ref, inputs }));
  }

  runsStartedByHand(
    remoteUrl: string,
    { workflowId, branch, createdSince }: RunsStartedByHandQuery,
  ): Promise<readonly CiRunOnHost[]> {
    return refusing(
      this.gitHub.runsStartedByHand(remoteUrl, { file: workflowId, branch, createdSince }),
    );
  }

  ciRun(remoteUrl: string, runId: number): Promise<CiRunOnHost | undefined> {
    return refusing(this.gitHub.run(remoteUrl, runId));
  }

  failedJobs(
    remoteUrl: string,
    runId: number,
    attempt: number,
  ): Promise<readonly FailedJobOnHost[]> {
    return refusing(this.gitHub.failedJobs(remoteUrl, runId, attempt));
  }

  jobLog(remoteUrl: string, jobId: number): Promise<string> {
    return refusing(this.gitHub.jobLog(remoteUrl, jobId));
  }

  tagCommit(remoteUrl: string, tag: string): Promise<string | undefined> {
    return refusing(this.gitHub.tagCommit(remoteUrl, tag));
  }

  workflowRunsUrl(remoteUrl: string, workflowId: string): string | undefined {
    return this.gitHub.workflowRunsUrl(remoteUrl, workflowId);
  }

  commitUrl(remoteUrl: string, commit: string): string | undefined {
    return this.gitHub.commitUrl(remoteUrl, commit);
  }

  async openIssues(remoteUrl: string, listing: IssueListing): Promise<readonly IssueOnHost[]> {
    return (await refusing(this.issues.openIssues(remoteUrl, listing))).map(toIssue);
  }

  async issue(remoteUrl: string, number: number): Promise<FoundIssueOnHost | undefined> {
    const found = await refusing(this.issues.issue(remoteUrl, number));
    return found && { ...toIssue(found), state: found.state };
  }

  commentOnIssue(remoteUrl: string, number: number, body: string): Promise<void> {
    return refusing(this.issues.comment(remoteUrl, number, body));
  }

  closeIssue(remoteUrl: string, number: number): Promise<void> {
    return refusing(this.issues.close(remoteUrl, number, "not_planned"));
  }

  reopenIssue(remoteUrl: string, number: number): Promise<void> {
    return refusing(this.issues.reopen(remoteUrl, number));
  }

  mergeMethods(remoteUrl: string, _number: number): Promise<MergeMethodsOnHost> {
    // GitHub's merge methods are the repository's, the same for each of its pull requests.
    return refusing(this.gitHub.mergeMethods(remoteUrl));
  }

  merge(remoteUrl: string, number: number, request: MergeRequest): Promise<MergedOnHost> {
    return refusing(this.gitHub.merge(remoteUrl, number, request));
  }

  close(remoteUrl: string, number: number): Promise<void> {
    return refusing(this.gitHub.close(remoteUrl, number));
  }
}

const KINDS: Readonly<Record<DispatchInputType, WorkflowInputKind>> = {
  string: "text",
  boolean: "yes-no",
  choice: "choice",
  number: "number",
  environment: "environment",
};

function toManualWorkflow({ file, name, url, inputs }: ManualWorkflowOnGitHub): ManualWorkflow {
  return { id: file, name, url, inputs: inputs.map(toWorkflowInput) };
}

function toIssue({
  number,
  title,
  body,
  url,
  author,
  labels,
  openedAt,
}: IssueOnGitHub): IssueOnHost {
  return { number, title, body, url, author, labels, openedAt };
}

function toWorkflowInput({ type, ...input }: DispatchInput): WorkflowInput {
  return { ...input, kind: KINDS[type] };
}

/** The github module's refusals as the code host's; anything else is a fault and stays as it is. */
async function refusing<Answer>(asked: Promise<Answer>): Promise<Answer> {
  try {
    return await asked;
  } catch (error) {
    if (error instanceof PullRequestChangedOnGitHub) throw new CodeHostChangedSince(error.message);
    if (
      error instanceof PullRequestNotChanged ||
      error instanceof PullRequestNotOpened ||
      error instanceof NotSignedInWithGitHub ||
      error instanceof GitHubAccessFailed
    ) {
      throw new CodeHostRefused(error.message);
    }
    throw error;
  }
}
