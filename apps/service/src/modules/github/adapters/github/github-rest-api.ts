import { createHash } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { z } from "zod";
import { outcomeOfError, outcomeOfHttp } from "../../../../platform/external-calls/call-outcome.js";
import type { ExternalOperation } from "../../../../platform/external-calls/external-call-names.js";
import {
  ExternalCalls,
  type SayOutcome,
} from "../../../../platform/external-calls/external-calls.js";
import { gitHubUrl, GitHubUrls } from "../../application/github-urls.js";
import type { GitHubApp } from "../../domain/github-app.js";
import type { GitHubRepository } from "../../domain/github-repository.js";
import {
  fullNameOf,
  type PullRequestToOpen,
  type RepositoryOnGitHub,
} from "../../domain/pull-request.js";
import type { MergeSettingsOnGitHub, RefusalOnGitHub } from "../../domain/merge-refusal.js";
import type { ChecksOnGitHub } from "../../domain/pull-request-status.js";
import { dispatchInputsOf, type DispatchInput } from "../../domain/workflow-dispatch.js";
import {
  GitHubApi,
  GitHubApiFailure,
  GitHubUnreachable,
  type DispatchableWorkflowOnGitHub,
  type FailedJobOnGitHub,
  type GitHubInstallation,
  type GitHubUser,
  type IssueCloseReason,
  type IssueListing,
  type IssueOnGitHubApi,
  type ListedPullRequest,
  type MergeAnswer,
  type PullRequestMerge,
  type PullRequestAnswer,
  type PullRequestDetail,
  type PullRequestOnGitHub,
  type RefsOnGitHub,
  type SignInCode,
  type TokenAnswer,
  type WorkflowDispatch,
  type WorkflowRunOnGitHub,
  type WorkflowRunsQuery,
} from "../../ports/github-api.js";
import { downloadedJobLog, JOB_LOG_GONE } from "./github-job-log.js";

const REST_HEADERS = {
  accept: "application/vnd.github+json",
  "x-github-api-version": "2022-11-28",
};

/** GitHub's largest page. */
const PAGE_SIZE = "100";

/** The most branches, and the most tags, `refsOf` lists. */
const MOST_REFS = 1000;

/** How many annotated tags naming one another `tagCommitOf` follows to a commit. */
const MOST_NESTED_TAGS = 5;

/** A call GitHub hasn't answered by then is given up, so a refresh can't hold up every git command. */
const CALL_TIMEOUT_MS = 30_000;

/**
 * The part of the manifest conversion's answer that is kept. zod drops every other key, so the
 * private key and webhook secret leave this file in no value.
 */
const convertedAppSchema = z.object({
  client_id: z.string().min(1),
  client_secret: z.string().min(1),
  slug: z.string().min(1),
  // A user's or organization's login; an enterprise owner has a slug instead.
  owner: z.union([z.object({ login: z.string().min(1) }), z.object({ slug: z.string().min(1) })]),
});

const refusalSchema = z.object({ error: z.string().min(1) });

/** The tokens GitHub hands out; the expiries and the refresh token are left out when tokens don't expire. */
const userTokensSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive().optional(),
  refresh_token: z.string().min(1).optional(),
  refresh_token_expires_in: z.number().positive().optional(),
});

const userSchema = z.object({ id: z.number().int().positive(), login: z.string().min(1) });

const installationsPageSchema = z.object({
  installations: z.array(
    z.object({
      id: z.number(),
      suspended_at: z.string().nullish(),
      // An enterprise's installation names its account by slug, without a login.
      account: z
        .object({
          login: z.string().min(1).optional(),
          slug: z.string().min(1).optional(),
          type: z.string().optional(),
        })
        .nullish(),
      permissions: z.record(z.string(), z.string()).optional(),
      html_url: z.string().min(1),
    }),
  ),
});

const repositoriesPageSchema = z.object({
  repositories: z.array(
    z.object({
      full_name: z.string().min(1),
      clone_url: z.string().min(1),
      private: z.boolean(),
      default_branch: z.string().min(1),
      pushed_at: z.string().nullish(),
      description: z.string().nullish(),
    }),
  ),
});

const pullRequestSchema = z.object({
  number: z.number().int().positive(),
  html_url: z.string().min(1),
});

const commitOfSchema = z.object({ ref: z.string().min(1), sha: z.string().min(1) });

const listedPullRequestSchema = pullRequestSchema.extend({
  title: z.string(),
  head: commitOfSchema,
  base: commitOfSchema,
});

const pullRequestDetailSchema = z.object({
  title: z.string(),
  body: z.string().nullish(),
  state: z.enum(["open", "closed"]),
  merged_at: z.string().nullish(),
  merge_commit_sha: z.string().nullish(),
  mergeable: z.boolean().nullish(),
  head: commitOfSchema,
  base: commitOfSchema,
});

const checkRunsPageSchema = z.object({
  check_runs: z.array(z.object({ status: z.string(), conclusion: z.string().nullish() })),
});

const combinedStatusSchema = z.object({ statuses: z.array(z.object({ state: z.string() })) });

const workflowRunSchema = z.object({
  id: z.number().int(),
  workflow_id: z.number().int(),
  name: z.string().nullish(),
  display_title: z.string().nullish(),
  run_number: z.number().int(),
  run_attempt: z.number().int().nullish(),
  event: z.string(),
  status: z.string().nullish(),
  conclusion: z.string().nullish(),
  head_branch: z.string().nullish(),
  head_sha: z.string(),
  html_url: z.string(),
  run_started_at: z.string().nullish(),
  updated_at: z.string(),
  created_at: z.string().nullish(),
  actor: z.object({ login: z.string() }).nullish(),
});

const workflowRunsPageSchema = z.object({ workflow_runs: z.array(workflowRunSchema) });

const jobsPageSchema = z.object({
  jobs: z.array(
    z.object({
      id: z.number().int(),
      name: z.string(),
      conclusion: z.string().nullish(),
      completed_at: z.string().nullish(),
      steps: z.array(z.object({ name: z.string(), conclusion: z.string().nullish() })).nullish(),
    }),
  ),
});
type JobRow = z.infer<typeof jobsPageSchema>["jobs"][number];

/** What a tag's ref, or an annotated tag, points at. */
const gitObjectSchema = z.object({ type: z.string(), sha: z.string().min(1) });
type GitObject = z.infer<typeof gitObjectSchema>;

const gitRefSchema = z.object({ ref: z.string(), object: gitObjectSchema });

const annotatedTagSchema = z.object({ object: gitObjectSchema });

const workflowsPageSchema = z.object({
  workflows: z.array(
    z.object({
      id: z.number().int(),
      name: z.string(),
      path: z.string(),
      state: z.string(),
      html_url: z.string(),
    }),
  ),
});

/** A file's contents; GitHub leaves `content` empty for a file over 1 MB. */
const fileContentsSchema = z.object({ content: z.string(), encoding: z.string() });

const refsPageSchema = z.array(z.object({ name: z.string() }));

/**
 * An issue, or a pull request, which GitHub's issues API lists too and marks with `pull_request`.
 * A deleted user's issue has no `user`.
 */
const issueSchema = z.object({
  number: z.number().int(),
  title: z.string(),
  body: z.string().nullish(),
  html_url: z.string(),
  user: z.object({ login: z.string(), html_url: z.string() }).nullish(),
  labels: z.array(z.union([z.string(), z.object({ name: z.string().nullish() })])),
  created_at: z.string(),
  state: z.enum(["open", "closed"]),
  closed_at: z.string().nullish(),
  pull_request: z.unknown().optional(),
});
type IssueRow = z.infer<typeof issueSchema>;

/** What a call is recorded as: its operation, and the repository that names its Project. */
interface CallFor {
  readonly operation: ExternalOperation<"GitHub">;
  readonly repository?: RepositoryOnGitHub;
}

/** A repository's merge settings; GitHub gives them only to those who may change them. */
const repositorySchema = z.object({
  allow_merge_commit: z.boolean().optional(),
  allow_squash_merge: z.boolean().optional(),
  allow_rebase_merge: z.boolean().optional(),
  delete_branch_on_merge: z.boolean().optional(),
});

const mergedSchema = z.object({ sha: z.string().min(1) });

/** A refusal's `message`, which GitHub writes for the user, such as "Pull Request is not mergeable". */
const refusalMessageSchema = z.object({ message: z.string() });

/** How many answers the conditional requests keep, the oldest read dropped first. */
const CACHED_ANSWERS = 500;

/** An answer kept for its ETag: what was parsed of its body, and its `Link` header. */
interface CachedAnswer {
  readonly etag: string;
  readonly parsed: unknown;
  readonly link: string | null;
}

/** A GET's answer: its status and, on a 200 (or a 304 the cache answered), its parsed body. */
interface ReadAnswer<T> {
  readonly status: number;
  readonly parsed: T | undefined;
  readonly link: string | null;
  /** GitHub's `message` of a refusal (never of a 200); only Actions' reads read it. */
  readonly message?: string;
}

/** GitHub refused a read with `status`; the message names the status only. */
class GitHubRefusedRead extends GitHubApiFailure {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "GitHubRefusedRead";
  }
}

/** A 422's body: `errors`, each with a `message` when GitHub words it, such as "A pull request already exists for …". */
const validationErrorsSchema = z.object({
  errors: z.array(z.object({ message: z.string().min(1).optional() })),
});

/**
 * GitHub's REST API (docs.github.com/rest) and the token endpoint on its website
 * (docs.github.com/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app),
 * on the base URLs The Office is given.
 */
@Injectable()
export class GitHubRestApi extends GitHubApi {
  /**
   * The answers to reads, by token and URL, for conditional requests
   * (docs.github.com/rest/using-the-rest-api/best-practices-for-using-the-rest-api#use-conditional-requests-if-appropriate):
   * a 304 doesn't count against the rate limit, so a list read every few seconds costs little.
   * Keyed by the token's hash, so no token sits in a key.
   */
  private readonly answers = new Map<string, CachedAnswer>();

  constructor(
    private readonly urls: GitHubUrls,
    private readonly externalCalls: ExternalCalls,
  ) {
    super();
  }

  async convertManifestCode(code: string): Promise<GitHubApp> {
    const url = gitHubUrl(this.urls.api, `/app-manifests/${encodeURIComponent(code)}/conversions`);
    const response = await this.call({ operation: "register app" }, url, {
      method: "POST",
      headers: REST_HEADERS,
    });
    if (response.status !== 201) {
      throw new GitHubApiFailure(conversionRefusal(response.status));
    }
    const parsed = convertedAppSchema.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) {
      throw new GitHubApiFailure(
        "GitHub's answer didn't name the App's Client ID, client secret, slug and owner. Register the App again.",
      );
    }
    const { client_id: clientId, client_secret: clientSecret, slug, owner } = parsed.data;
    return { clientId, clientSecret, slug, owner: "login" in owner ? owner.login : owner.slug };
  }

  async exchangeSignInCode(app: GitHubApp, signIn: SignInCode): Promise<TokenAnswer> {
    // Sent in the body, never the URL, so neither the secret nor the code reaches a log of URLs.
    const response = await this.call(
      { operation: "exchange sign-in code" },
      gitHubUrl(this.urls.web, "/login/oauth/access_token"),
      {
        method: "POST",
        // Without it, GitHub answers form-encoded.
        headers: { accept: "application/json" },
        body: new URLSearchParams({
          client_id: app.clientId,
          client_secret: app.clientSecret,
          code: signIn.code,
          redirect_uri: signIn.redirectUri,
          code_verifier: signIn.codeVerifier,
        }),
      },
    );
    return tokenAnswerOf(response, "the sign-in");
  }

  async refreshUserToken(app: GitHubApp, refreshToken: string): Promise<TokenAnswer> {
    // docs.github.com/apps/creating-github-apps/authenticating-with-a-github-app/refreshing-user-access-tokens
    const response = await this.call(
      { operation: "refresh sign-in" },
      gitHubUrl(this.urls.web, "/login/oauth/access_token"),
      {
        method: "POST",
        headers: { accept: "application/json" },
        body: new URLSearchParams({
          client_id: app.clientId,
          client_secret: app.clientSecret,
          grant_type: "refresh_token",
          refresh_token: refreshToken,
        }),
      },
    );
    return tokenAnswerOf(response, "renewing the sign-in");
  }

  async userOf(accessToken: string): Promise<GitHubUser> {
    const response = await this.call(
      { operation: "read user" },
      gitHubUrl(this.urls.api, "/user"),
      {
        headers: { ...REST_HEADERS, authorization: `Bearer ${accessToken}` },
      },
    );
    const parsed = userSchema.safeParse(await response.json().catch(() => undefined));
    if (response.status !== 200 || !parsed.success) {
      throw new GitHubApiFailure(
        `GitHub didn't say who signed in (HTTP ${response.status}). Sign in again.`,
      );
    }
    return parsed.data;
  }

  async revokeUserToken(app: GitHubApp, accessToken: string): Promise<void> {
    // docs.github.com/rest/apps/oauth-applications#delete-an-app-token: this token only, never
    // `/grant`, which would end every token of the user's, the git identity's among them.
    const credentials = Buffer.from(`${app.clientId}:${app.clientSecret}`).toString("base64");
    const response = await this.call(
      { operation: "revoke sign-in" },
      gitHubUrl(this.urls.api, `/applications/${encodeURIComponent(app.clientId)}/token`),
      {
        method: "DELETE",
        headers: {
          ...REST_HEADERS,
          authorization: `Basic ${credentials}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ access_token: accessToken }),
      },
    );
    if (response.status !== 204) {
      throw new GitHubApiFailure(`GitHub didn't revoke the token (HTTP ${response.status}).`);
    }
  }

  async installationsOf(accessToken: string): Promise<readonly GitHubInstallation[]> {
    // docs.github.com/rest/apps/installations, "accessible to the user access token".
    const installations = await this.everyPage(
      { operation: "list installations" },
      gitHubUrl(this.urls.api, "/user/installations"),
      accessToken,
      (body) => installationsPageSchema.safeParse(body).data?.installations,
      "GitHub didn't list the installations of the GitHub App",
    );
    return installations.map((installation) => ({
      id: installation.id,
      suspended: Boolean(installation.suspended_at),
      account:
        installation.account?.login ??
        installation.account?.slug ??
        `installation ${installation.id}`,
      accountType: installation.account?.type ?? "",
      permissions: installation.permissions ?? {},
      url: installation.html_url,
    }));
  }

  async repositoriesOf(accessToken: string): Promise<readonly GitHubRepository[]> {
    const installations = await this.installationsOf(accessToken);
    const repositories: GitHubRepository[] = [];
    // A suspended installation's repositories can't be reached with the user's token.
    for (const { id } of installations.filter((installation) => !installation.suspended)) {
      const page = await this.everyPage(
        { operation: "list repositories" },
        gitHubUrl(this.urls.api, `/user/installations/${id}/repositories`),
        accessToken,
        (body) => repositoriesPageSchema.safeParse(body).data?.repositories,
        "GitHub didn't list the repositories the App is installed on",
      );
      repositories.push(
        ...page.map((repository) => ({
          fullName: repository.full_name,
          repositoryUrl: repository.clone_url,
          private: repository.private,
          defaultBranch: repository.default_branch,
          pushedAt: repository.pushed_at ?? null,
          description: repository.description ?? "",
        })),
      );
    }
    return repositories.toSorted((a, b) => a.fullName.localeCompare(b.fullName));
  }

  async openPullRequest(
    accessToken: string,
    pullRequest: PullRequestToOpen,
  ): Promise<PullRequestAnswer> {
    const { repository, base, head, title, body } = pullRequest;
    // docs.github.com/rest/pulls/pulls#create-a-pull-request
    const response = await this.call(
      { operation: "open pull request", repository },
      gitHubUrl(this.urls.api, pullsPathOf(repository)),
      {
        method: "POST",
        headers: {
          ...REST_HEADERS,
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ title, head, base, body }),
      },
    );
    const answer: unknown = await response.json().catch(() => undefined);
    if (response.status !== 201) {
      return { kind: "refused", status: response.status, reasons: validationReasonsOf(answer) };
    }
    const opened = pullRequestSchema.safeParse(answer);
    if (!opened.success) {
      throw new GitHubApiFailure("GitHub's answer held no pull request (HTTP 201).");
    }
    return { kind: "opened", number: opened.data.number, url: opened.data.html_url };
  }

  async openPullRequestOf(
    accessToken: string,
    repository: RepositoryOnGitHub,
    head: string,
    base: string,
  ): Promise<PullRequestOnGitHub | undefined> {
    // docs.github.com/rest/pulls/pulls#list-pull-requests: `head` is `owner:branch`.
    const url = gitHubUrl(this.urls.api, pullsPathOf(repository));
    url.searchParams.set("state", "open");
    url.searchParams.set("head", `${repository.owner}:${head}`);
    url.searchParams.set("base", base);
    const response = await this.call({ operation: "list pull requests", repository }, url, {
      headers: { ...REST_HEADERS, authorization: `Bearer ${accessToken}` },
    });
    const listed = z
      .array(pullRequestSchema)
      .safeParse(await response.json().catch(() => undefined));
    if (response.status !== 200 || !listed.success) {
      throw new GitHubApiFailure(
        `GitHub didn't list the open pull requests of ${fullNameOf(repository)} (HTTP ${response.status}).`,
      );
    }
    const found = listed.data[0];
    return found && { number: found.number, url: found.html_url };
  }

  async openPullRequestsOf(
    accessToken: string,
    repository: RepositoryOnGitHub,
  ): Promise<readonly ListedPullRequest[]> {
    // docs.github.com/rest/pulls/pulls#list-pull-requests
    const url = gitHubUrl(this.urls.api, pullsPathOf(repository));
    url.searchParams.set("state", "open");
    const listed = await this.everyPage(
      { operation: "list pull requests", repository },
      url,
      accessToken,
      (body) => z.array(listedPullRequestSchema).safeParse(body).data,
      `GitHub didn't list the open pull requests of ${fullNameOf(repository)}`,
    );
    return listed.map((pullRequest) => ({
      number: pullRequest.number,
      url: pullRequest.html_url,
      title: pullRequest.title,
      head: pullRequest.head.ref,
      base: pullRequest.base.ref,
      headSha: pullRequest.head.sha,
      baseSha: pullRequest.base.sha,
    }));
  }

  async pullRequestOf(
    accessToken: string,
    repository: RepositoryOnGitHub,
    number: number,
  ): Promise<PullRequestDetail> {
    // docs.github.com/rest/pulls/pulls#get-a-pull-request
    const url = gitHubUrl(this.urls.api, `${pullsPathOf(repository)}/${number}`);
    const answer = await this.read(
      { operation: "read pull request", repository },
      url,
      accessToken,
      (body) => pullRequestDetailSchema.safeParse(body).data,
    );
    if (answer.parsed === undefined) {
      throw new GitHubApiFailure(
        `GitHub didn't give pull request #${number} of ${fullNameOf(repository)} (HTTP ${answer.status}).`,
      );
    }
    const {
      title,
      body,
      state,
      merged_at: mergedAt,
      merge_commit_sha: mergeCommitSha,
      mergeable,
      head,
      base,
    } = answer.parsed;
    return {
      title,
      body: body ?? "",
      state,
      mergedAt: mergedAt ?? null,
      mergeCommitSha: mergeCommitSha ?? null,
      mergeable: mergeable ?? null,
      headSha: head.sha,
      baseSha: base.sha,
    };
  }

  async checksOf(
    accessToken: string,
    repository: RepositoryOnGitHub,
    sha: string,
  ): Promise<ChecksOnGitHub> {
    const commitPath = `/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}/commits/${encodeURIComponent(sha)}`;
    try {
      // docs.github.com/rest/checks/runs#list-check-runs-for-a-git-reference: by default the latest
      // run of each check only, so a re-run that passed replaces the failure before it.
      const runs = await this.everyPage(
        { operation: "read checks", repository },
        gitHubUrl(this.urls.api, `${commitPath}/check-runs`),
        accessToken,
        (body) => checkRunsPageSchema.safeParse(body).data?.check_runs,
        `GitHub didn't list the checks of ${fullNameOf(repository)} at ${sha}`,
      );
      // docs.github.com/rest/commits/statuses#get-the-combined-status-for-a-specific-reference:
      // its `statuses`, the latest of each context, rather than its `state`, which is `pending`
      // for a commit with no status at all.
      const statusUrl = gitHubUrl(this.urls.api, `${commitPath}/status`);
      statusUrl.searchParams.set("per_page", PAGE_SIZE);
      const combined = await this.read(
        { operation: "read checks", repository },
        statusUrl,
        accessToken,
        (body) => combinedStatusSchema.safeParse(body).data?.statuses,
      );
      if (combined.parsed === undefined) {
        throw new GitHubRefusedRead(
          `GitHub didn't give the commit statuses of ${fullNameOf(repository)} at ${sha} (HTTP ${combined.status}).`,
          combined.status,
        );
      }
      return {
        kind: "read",
        runs: runs.map((run) => ({ status: run.status, conclusion: run.conclusion ?? null })),
        statuses: combined.parsed,
      };
    } catch (error) {
      // An installation without the Checks or Commit statuses permission is refused them.
      if (error instanceof GitHubRefusedRead && (error.status === 403 || error.status === 404)) {
        return { kind: "unreadable" };
      }
      throw error;
    }
  }

  async workflowRunsOf(
    accessToken: string,
    repository: RepositoryOnGitHub,
    count = 30,
  ): Promise<readonly WorkflowRunOnGitHub[]> {
    // docs.github.com/rest/actions/workflow-runs#list-workflow-runs-for-a-repository: one page.
    const url = gitHubUrl(this.urls.api, runsPathOf(repository));
    url.searchParams.set("per_page", String(count));
    const answer = await this.read(
      { operation: "list CI runs", repository },
      url,
      accessToken,
      (body) => workflowRunsPageSchema.safeParse(body).data?.workflow_runs,
    );
    if (answer.parsed === undefined) {
      throw new GitHubApiFailure(
        answer.status === 403 || answer.status === 404
          ? `GitHub refused to read the Actions runs of ${fullNameOf(repository)} (HTTP ${answer.status})${answer.message === undefined ? "." : `: ${answer.message}`}`
          : `GitHub didn't list the Actions runs of ${fullNameOf(repository)} (HTTP ${answer.status}).`,
      );
    }
    return answer.parsed.map(toWorkflowRun);
  }

  async workflowRunsOfFile(
    accessToken: string,
    repository: RepositoryOnGitHub,
    { file, branch, event, actor, createdSince }: WorkflowRunsQuery,
  ): Promise<readonly WorkflowRunOnGitHub[]> {
    // docs.github.com/rest/actions/workflow-runs#list-workflow-runs-for-a-workflow: one page.
    const url = gitHubUrl(
      this.urls.api,
      `${repositoryPathOf(repository)}/actions/workflows/${encodeURIComponent(file)}/runs`,
    );
    url.searchParams.set("branch", branch);
    url.searchParams.set("event", event);
    url.searchParams.set("actor", actor);
    url.searchParams.set("created", `>=${createdSince.toISOString().replace(/\.\d{3}Z$/, "Z")}`);
    url.searchParams.set("per_page", PAGE_SIZE);
    const answer = await this.read(
      { operation: "list CI runs", repository },
      url,
      accessToken,
      (body) => workflowRunsPageSchema.safeParse(body).data?.workflow_runs,
    );
    if (answer.parsed === undefined) {
      throw new GitHubApiFailure(
        answer.status === 403 || answer.status === 404
          ? `GitHub refused to read the runs of ${file} of ${fullNameOf(repository)} (HTTP ${answer.status})${answer.message === undefined ? "." : `: ${answer.message}`}`
          : `GitHub didn't list the runs of ${file} of ${fullNameOf(repository)} (HTTP ${answer.status}).`,
      );
    }
    return answer.parsed.map(toWorkflowRun);
  }

  async workflowRunOf(
    accessToken: string,
    repository: RepositoryOnGitHub,
    runId: number,
  ): Promise<WorkflowRunOnGitHub | undefined> {
    // docs.github.com/rest/actions/workflow-runs#get-a-workflow-run
    const url = gitHubUrl(this.urls.api, `${runsPathOf(repository)}/${runId}`);
    const answer = await this.read(
      { operation: "read CI run", repository },
      url,
      accessToken,
      (body) => workflowRunSchema.safeParse(body).data,
    );
    if (answer.status === 404) return undefined;
    if (answer.parsed === undefined) {
      throw new GitHubApiFailure(
        answer.status === 403
          ? `GitHub refused to read run ${runId} of ${fullNameOf(repository)} (HTTP 403)${answer.message === undefined ? "." : `: ${answer.message}`}`
          : `GitHub didn't answer run ${runId} of ${fullNameOf(repository)} (HTTP ${answer.status}).`,
      );
    }
    return toWorkflowRun(answer.parsed);
  }

  async rerunWorkflowRun(
    accessToken: string,
    repository: RepositoryOnGitHub,
    runId: number,
    onlyFailed: boolean,
  ): Promise<void> {
    // docs.github.com/rest/actions/workflow-runs#re-run-a-workflow
    // and #re-run-failed-jobs-from-a-workflow-run
    const path = `${runsPathOf(repository)}/${runId}/${onlyFailed ? "rerun-failed-jobs" : "rerun"}`;
    const response = await this.call(
      { operation: "rerun CI run", repository },
      gitHubUrl(this.urls.api, path),
      {
        method: "POST",
        headers: { ...REST_HEADERS, authorization: `Bearer ${accessToken}` },
      },
    );
    if (response.status === 201) {
      // The runs listed before no longer hold the run's state.
      this.forgetRuns(repository);
      return;
    }
    const body: unknown = await response.json().catch(() => undefined);
    const message = refusalMessageOf(body) || undefined;
    if ([403, 404, 422].includes(response.status)) {
      throw new GitHubApiFailure(
        `GitHub refused to re-run run ${runId} of ${fullNameOf(repository)} (HTTP ${response.status})${message === undefined ? "." : `: ${message}`}`,
      );
    }
    throw new GitHubApiFailure(
      `GitHub didn't re-run run ${runId} of ${fullNameOf(repository)} (HTTP ${response.status}).`,
    );
  }

  async failedJobsOf(
    accessToken: string,
    repository: RepositoryOnGitHub,
    runId: number,
    attempt: number,
  ): Promise<readonly FailedJobOnGitHub[]> {
    // docs.github.com/rest/actions/workflow-jobs#list-jobs-for-a-workflow-run-attempt
    return this.everyPage(
      { operation: "list CI jobs", repository },
      gitHubUrl(this.urls.api, `${runsPathOf(repository)}/${runId}/attempts/${attempt}/jobs`),
      accessToken,
      (body) => jobsPageSchema.safeParse(body).data?.jobs.filter(hasFailed).map(toFailedJob),
      `GitHub didn't list the jobs of run ${runId} of ${fullNameOf(repository)}`,
    );
  }

  async jobLogOf(
    accessToken: string,
    repository: RepositoryOnGitHub,
    jobId: number,
  ): Promise<string> {
    // docs.github.com/rest/actions/workflow-jobs#download-job-logs-for-a-workflow-run: a 302 to a
    // signed URL on another host, followed by hand so the token stays with GitHub's API.
    const url = gitHubUrl(
      this.urls.api,
      `${repositoryPathOf(repository)}/actions/jobs/${jobId}/logs`,
    );
    // One call: the redirect and the download of the body it leads to.
    return this.recorded({ operation: "download job log", repository }, async (sayOutcome) => {
      const init: RequestInit = {
        headers: { ...REST_HEADERS, authorization: `Bearer ${accessToken}` },
        redirect: "manual",
      };
      const response = await this.send(url, init, sayOutcome);
      if (response.status < 400) return downloadedJobLog(response, url, sayOutcome);
      if (response.status === 404 || response.status === 410) {
        throw new GitHubApiFailure(JOB_LOG_GONE);
      }
      const refusal: unknown = await response.json().catch(() => undefined);
      throw refusedRead(
        `the log of job ${jobId} of ${fullNameOf(repository)}`,
        response.status,
        refusalMessageOf(refusal),
      );
    });
  }

  async tagCommitOf(
    accessToken: string,
    repository: RepositoryOnGitHub,
    tag: string,
  ): Promise<string | undefined> {
    // docs.github.com/rest/git/refs#get-a-reference
    const encodedTag = tag.split("/").map(encodeURIComponent).join("/");
    const url = gitHubUrl(
      this.urls.api,
      `${repositoryPathOf(repository)}/git/ref/tags/${encodedTag}`,
    );
    const answer = await this.read(
      { operation: "read tag", repository },
      url,
      accessToken,
      (body) => gitRefSchema.safeParse(body).data,
    );
    if (answer.status === 404) return undefined;
    if (answer.parsed === undefined) {
      throw refusedRead(
        `the tag ${tag} of ${fullNameOf(repository)}`,
        answer.status,
        answer.message,
      );
    }
    if (answer.parsed.ref !== `refs/tags/${tag}`) return undefined;
    return this.commitBehind(accessToken, repository, answer.parsed.object);
  }

  async workflowNamesOf(
    accessToken: string,
    repository: RepositoryOnGitHub,
  ): Promise<ReadonlyMap<number, string>> {
    const listed = await this.listedWorkflowsOf(accessToken, repository);
    return new Map(listed.map(({ id, name }) => [id, name]));
  }

  async workflowsOf(
    accessToken: string,
    repository: RepositoryOnGitHub,
    ref: string,
  ): Promise<readonly DispatchableWorkflowOnGitHub[]> {
    const listed = await this.listedWorkflowsOf(accessToken, repository);
    // A workflow GitHub lists elsewhere, such as Dependabot's or Pages', has no file to read.
    const withFiles = listed.filter(
      (each) => each.state === "active" && each.path.startsWith(".github/workflows/"),
    );
    const read = await Promise.all(
      withFiles.map(async (workflow) => ({
        workflow,
        inputs: await this.dispatchInputsAt(accessToken, repository, workflow.path, ref),
      })),
    );
    return read.flatMap(({ workflow, inputs }) =>
      inputs === undefined
        ? []
        : [
            {
              file: workflow.path.slice(workflow.path.lastIndexOf("/") + 1),
              name: workflow.name,
              url: workflow.html_url,
              inputs,
            },
          ],
    );
  }

  async refsOf(accessToken: string, repository: RepositoryOnGitHub): Promise<RefsOnGitHub> {
    // docs.github.com/rest/branches/branches#list-branches and docs.github.com/rest/repos/repos#list-repository-tags
    const namesOf = async (kind: "branches" | "tags"): Promise<string[]> => {
      const refs = await this.everyPage(
        { operation: "list branches and tags", repository },
        gitHubUrl(this.urls.api, `${repositoryPathOf(repository)}/${kind}`),
        accessToken,
        (body) => refsPageSchema.safeParse(body).data,
        `GitHub didn't list the ${kind} of ${fullNameOf(repository)}`,
        MOST_REFS,
      );
      return refs.map((ref) => ref.name);
    };
    return { branches: await namesOf("branches"), tags: await namesOf("tags") };
  }

  async dispatchWorkflow(
    accessToken: string,
    repository: RepositoryOnGitHub,
    { file, ref, inputs }: WorkflowDispatch,
  ): Promise<void> {
    // docs.github.com/rest/actions/workflows#create-a-workflow-dispatch-event: 204, no run's id.
    const path = `${repositoryPathOf(repository)}/actions/workflows/${encodeURIComponent(file)}/dispatches`;
    const response = await this.call(
      { operation: "start workflow", repository },
      gitHubUrl(this.urls.api, path),
      {
        method: "POST",
        headers: this.writeHeaders(accessToken),
        body: JSON.stringify({ ref, inputs }),
      },
    );
    if (response.status === 204) {
      // The runs listed before don't hold the run it queued.
      this.forgetRuns(repository);
      return;
    }
    const body: unknown = await response.json().catch(() => undefined);
    const message = refusalMessageOf(body) || undefined;
    if ([403, 404, 422].includes(response.status)) {
      throw new GitHubApiFailure(
        `GitHub refused to start ${file} on ${ref} in ${fullNameOf(repository)} (HTTP ${response.status})${message === undefined ? "." : `: ${message}`}`,
      );
    }
    throw new GitHubApiFailure(
      `GitHub didn't start ${file} on ${ref} in ${fullNameOf(repository)} (HTTP ${response.status}).`,
    );
  }

  async openIssuesOf(
    accessToken: string,
    repository: RepositoryOnGitHub,
    { label, direction, most }: IssueListing,
  ): Promise<readonly IssueOnGitHubApi[]> {
    // docs.github.com/rest/issues/issues#list-repository-issues: pull requests come too.
    const url = gitHubUrl(this.urls.api, `${repositoryPathOf(repository)}/issues`);
    url.searchParams.set("state", "open");
    url.searchParams.set("sort", "created");
    url.searchParams.set("direction", direction);
    if (label !== undefined) url.searchParams.set("labels", label);
    const listed = await this.everyPage(
      { operation: "list issues", repository },
      url,
      accessToken,
      (body) =>
        z
          .array(issueSchema)
          .safeParse(body)
          .data?.filter((issue) => issue.pull_request === undefined),
      `GitHub didn't list the open issues of ${fullNameOf(repository)}`,
      most,
    );
    return listed.map((issue) => this.toIssue(issue));
  }

  async issueOf(
    accessToken: string,
    repository: RepositoryOnGitHub,
    number: number,
  ): Promise<IssueOnGitHubApi | undefined> {
    // docs.github.com/rest/issues/issues#get-an-issue: 404 gone, 410 deleted or issues turned off.
    const url = gitHubUrl(this.urls.api, `${repositoryPathOf(repository)}/issues/${number}`);
    const answer = await this.read(
      { operation: "read issue", repository },
      url,
      accessToken,
      (body) => issueSchema.safeParse(body).data,
    );
    if (answer.status === 404 || answer.status === 410) return undefined;
    if (answer.parsed === undefined) {
      throw new GitHubApiFailure(
        answer.status === 403
          ? `GitHub refused to read issue #${number} of ${fullNameOf(repository)} (HTTP 403)${answer.message === undefined ? "." : `: ${answer.message}`}`
          : `GitHub didn't give issue #${number} of ${fullNameOf(repository)} (HTTP ${answer.status}).`,
      );
    }
    return answer.parsed.pull_request === undefined ? this.toIssue(answer.parsed) : undefined;
  }

  async commentOnIssue(
    accessToken: string,
    repository: RepositoryOnGitHub,
    number: number,
    body: string,
  ): Promise<void> {
    // docs.github.com/rest/issues/comments#create-an-issue-comment
    const path = `${repositoryPathOf(repository)}/issues/${number}/comments`;
    const response = await this.call(
      { operation: "comment on issue", repository },
      gitHubUrl(this.urls.api, path),
      {
        method: "POST",
        headers: this.writeHeaders(accessToken),
        body: JSON.stringify({ body }),
      },
    );
    if (response.status === 201) return;
    await this.refuseIssueWrite(response, `comment on #${number} of ${fullNameOf(repository)}`);
  }

  async closeIssue(
    accessToken: string,
    repository: RepositoryOnGitHub,
    number: number,
    reason: IssueCloseReason,
  ): Promise<void> {
    // docs.github.com/rest/issues/issues#update-an-issue
    const path = `${repositoryPathOf(repository)}/issues/${number}`;
    const response = await this.call(
      { operation: "close issue", repository },
      gitHubUrl(this.urls.api, path),
      {
        method: "PATCH",
        headers: this.writeHeaders(accessToken),
        body: JSON.stringify({ state: "closed", state_reason: reason }),
      },
    );
    if (response.status === 200) return;
    await this.refuseIssueWrite(response, `close #${number} of ${fullNameOf(repository)}`);
  }

  async reopenIssue(
    accessToken: string,
    repository: RepositoryOnGitHub,
    number: number,
  ): Promise<void> {
    // docs.github.com/rest/issues/issues#update-an-issue
    const path = `${repositoryPathOf(repository)}/issues/${number}`;
    const response = await this.call(
      { operation: "reopen issue", repository },
      gitHubUrl(this.urls.api, path),
      {
        method: "PATCH",
        headers: this.writeHeaders(accessToken),
        body: JSON.stringify({ state: "open" }),
      },
    );
    if (response.status === 200) return;
    await this.refuseIssueWrite(response, `reopen #${number} of ${fullNameOf(repository)}`);
  }

  async repositoryOf(
    accessToken: string,
    repository: RepositoryOnGitHub,
  ): Promise<MergeSettingsOnGitHub> {
    // docs.github.com/rest/repos/repos#get-a-repository
    const url = gitHubUrl(this.urls.api, repositoryPathOf(repository));
    const answer = await this.read(
      { operation: "read repository", repository },
      url,
      accessToken,
      (body) => repositorySchema.safeParse(body).data,
    );
    if (answer.parsed === undefined) {
      throw new GitHubApiFailure(
        `GitHub didn't give ${fullNameOf(repository)} (HTTP ${answer.status}).`,
      );
    }
    const settings = answer.parsed;
    return {
      allowMergeCommit: settings.allow_merge_commit,
      allowSquashMerge: settings.allow_squash_merge,
      allowRebaseMerge: settings.allow_rebase_merge,
      deleteBranchOnMerge: settings.delete_branch_on_merge,
    };
  }

  async mergePullRequest(
    accessToken: string,
    repository: RepositoryOnGitHub,
    number: number,
    { method, sha, commitTitle, commitMessage }: PullRequestMerge,
  ): Promise<MergeAnswer> {
    // docs.github.com/rest/pulls/pulls#merge-a-pull-request: `sha` makes GitHub refuse (409) a head
    // that moved since. The branch is never deleted.
    const url = gitHubUrl(this.urls.api, `${pullsPathOf(repository)}/${number}/merge`);
    const response = await this.call({ operation: "merge pull request", repository }, url, {
      method: "PUT",
      headers: this.writeHeaders(accessToken),
      body: JSON.stringify({
        merge_method: method,
        sha,
        ...(commitTitle !== undefined && { commit_title: commitTitle }),
        ...(commitMessage !== undefined && { commit_message: commitMessage }),
      }),
    });
    const answer: unknown = await response.json().catch(() => undefined);
    if (response.status !== 200) {
      return { kind: "refused", status: response.status, message: refusalMessageOf(answer) };
    }
    const merged = mergedSchema.safeParse(answer);
    if (!merged.success) {
      throw new GitHubApiFailure("GitHub's answer to the merge held no commit (HTTP 200).");
    }
    return { kind: "merged", sha: merged.data.sha };
  }

  async closePullRequest(
    accessToken: string,
    repository: RepositoryOnGitHub,
    number: number,
  ): Promise<RefusalOnGitHub | undefined> {
    // docs.github.com/rest/pulls/pulls#update-a-pull-request
    const url = gitHubUrl(this.urls.api, `${pullsPathOf(repository)}/${number}`);
    const response = await this.call({ operation: "close pull request", repository }, url, {
      method: "PATCH",
      headers: this.writeHeaders(accessToken),
      body: JSON.stringify({ state: "closed" }),
    });
    const answer: unknown = await response.json().catch(() => undefined);
    if (response.status === 200) return undefined;
    return { status: response.status, message: refusalMessageOf(answer) };
  }

  /**
   * The `workflow_dispatch` inputs the file at `path` declares at `ref`; undefined when it doesn't
   * declare the trigger or isn't there (404).
   */
  private async dispatchInputsAt(
    accessToken: string,
    repository: RepositoryOnGitHub,
    path: string,
    ref: string,
  ): Promise<readonly DispatchInput[] | undefined> {
    // docs.github.com/rest/repos/contents#get-repository-content: base64 for a file.
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const url = gitHubUrl(this.urls.api, `${repositoryPathOf(repository)}/contents/${encodedPath}`);
    url.searchParams.set("ref", ref);
    // Kept as the inputs read, not the file, so a 304 parses nothing again.
    const answer = await this.read(
      { operation: "read workflow", repository },
      url,
      accessToken,
      (body) => {
        const file = fileContentsSchema.safeParse(body).data;
        if (file === undefined) return undefined;
        const text =
          file.encoding === "base64" ? Buffer.from(file.content, "base64").toString() : "";
        return { inputs: dispatchInputsOf(text) };
      },
    );
    if (answer.status === 404) return undefined;
    if (answer.parsed === undefined) {
      throw new GitHubApiFailure(
        answer.status === 403
          ? `GitHub refused to read ${path} of ${fullNameOf(repository)} at ${ref} (HTTP 403)${answer.message === undefined ? "." : `: ${answer.message}`}`
          : `GitHub didn't give ${path} of ${fullNameOf(repository)} at ${ref} (HTTP ${answer.status}).`,
      );
    }
    return answer.parsed.inputs;
  }

  /** The commit `object` is or, through annotated tags, names; undefined when it leads to none. */
  private async commitBehind(
    accessToken: string,
    repository: RepositoryOnGitHub,
    object: GitObject,
  ): Promise<string | undefined> {
    let current = object;
    for (let followed = 0; current.type === "tag" && followed < MOST_NESTED_TAGS; followed += 1) {
      current = await this.taggedObject(accessToken, repository, current.sha);
    }
    return current.type === "commit" ? current.sha : undefined;
  }

  private async taggedObject(
    accessToken: string,
    repository: RepositoryOnGitHub,
    sha: string,
  ): Promise<GitObject> {
    // docs.github.com/rest/git/tags#get-a-tag
    const url = gitHubUrl(
      this.urls.api,
      `${repositoryPathOf(repository)}/git/tags/${encodeURIComponent(sha)}`,
    );
    const answer = await this.read(
      { operation: "read tag", repository },
      url,
      accessToken,
      (body) => annotatedTagSchema.safeParse(body).data?.object,
    );
    if (answer.parsed === undefined) {
      throw refusedRead(
        `the annotated tag ${sha} of ${fullNameOf(repository)}`,
        answer.status,
        answer.message,
      );
    }
    return answer.parsed;
  }

  /** An issue in the port's words; a deleted user's is GitHub's `ghost`. */
  private toIssue(issue: IssueRow): IssueOnGitHubApi {
    return {
      number: issue.number,
      title: issue.title,
      body: issue.body ?? "",
      url: issue.html_url,
      authorLogin: issue.user?.login ?? "ghost",
      authorUrl: issue.user?.html_url ?? `${this.urls.web.replace(/\/$/, "")}/ghost`,
      labels: issue.labels.flatMap((label) =>
        typeof label === "string" ? [label] : label.name ? [label.name] : [],
      ),
      createdAt: issue.created_at,
      state: issue.state,
      closedAt: issue.closed_at ?? null,
    };
  }

  /** A write to an issue GitHub didn't take, as a failure quoting its message when it refused. */
  private async refuseIssueWrite(response: Response, what: string): Promise<never> {
    const body: unknown = await response.json().catch(() => undefined);
    const message = refusalMessageOf(body) || undefined;
    if ([403, 404, 410, 422].includes(response.status)) {
      throw new GitHubApiFailure(
        `GitHub refused to ${what} (HTTP ${response.status})${message === undefined ? "." : `: ${message}`}`,
      );
    }
    throw new GitHubApiFailure(`GitHub didn't ${what} (HTTP ${response.status}).`);
  }

  /** Every workflow GitHub lists for the repository, whatever its state. */
  private listedWorkflowsOf(
    accessToken: string,
    repository: RepositoryOnGitHub,
  ): Promise<readonly z.infer<typeof workflowsPageSchema>["workflows"][number][]> {
    // docs.github.com/rest/actions/workflows#list-repository-workflows
    return this.everyPage(
      { operation: "list workflows", repository },
      gitHubUrl(this.urls.api, `${repositoryPathOf(repository)}/actions/workflows`),
      accessToken,
      (body) => workflowsPageSchema.safeParse(body).data?.workflows,
      `GitHub didn't list the workflows of ${fullNameOf(repository)}`,
    );
  }

  /** Drops the repository's runs listed before, so the next list asks GitHub afresh. */
  private forgetRuns(repository: RepositoryOnGitHub): void {
    const listed = gitHubUrl(this.urls.api, runsPathOf(repository)).href;
    for (const key of this.answers.keys()) {
      if (key.slice(key.indexOf(" ") + 1).startsWith(listed)) this.answers.delete(key);
    }
  }

  private writeHeaders(accessToken: string): Record<string, string> {
    return {
      ...REST_HEADERS,
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
    };
  }

  /**
   * Every page of a list, following the `Link` header's `next` until there is none
   * (docs.github.com/rest/using-the-rest-api/using-pagination-in-the-rest-api). `failure` says
   * what wasn't listed, GitHub's status added. Stops once it has `most` items, giving no more.
   */
  private async everyPage<T>(
    of: CallFor,
    first: URL,
    accessToken: string,
    itemsOf: (body: unknown) => T[] | undefined,
    failure: string,
    most = Infinity,
  ): Promise<T[]> {
    const items: T[] = [];
    let url: URL | undefined = new URL(first);
    url.searchParams.set("per_page", PAGE_SIZE);
    while (url !== undefined && items.length < most) {
      const page = await this.read(of, url, accessToken, itemsOf);
      if (page.parsed === undefined) {
        throw new GitHubRefusedRead(`${failure} (HTTP ${page.status}).`, page.status);
      }
      items.push(...page.parsed);
      url = this.nextPageOf(page.link);
    }
    return items.slice(0, most);
  }

  /**
   * A GET as the token's user, conditional on the ETag of the answer it had before: on a 304 that
   * answer is given again. `parse` gives undefined for a body it can't read, which a 200 isn't
   * kept with; only what it parsed is kept, never the whole body.
   */
  private async read<T>(
    of: CallFor,
    url: URL,
    accessToken: string,
    parse: (body: unknown) => T | undefined,
  ): Promise<ReadAnswer<T>> {
    const key = `${createHash("sha256").update(accessToken).digest("base64url")} ${url.href}`;
    const cached = this.answers.get(key);
    const response = await this.call(of, url, {
      headers: {
        ...REST_HEADERS,
        authorization: `Bearer ${accessToken}`,
        ...(cached && { "if-none-match": cached.etag }),
      },
    });
    if (response.status === 304 && cached !== undefined) {
      this.keep(key, cached);
      // Parsed by the same `parse`: the key holds the URL, and each URL is read one way.
      return { status: 200, parsed: cached.parsed as T, link: cached.link };
    }
    const link = response.headers.get("link");
    if (response.status !== 200) {
      const refusal: unknown = await response.json().catch(() => undefined);
      const message = refusalMessageOf(refusal);
      return { status: response.status, parsed: undefined, link, ...(message && { message }) };
    }
    const parsed = parse(await response.json().catch(() => undefined));
    const etag = response.headers.get("etag");
    if (parsed !== undefined && etag !== null) this.keep(key, { etag, parsed, link });
    return { status: 200, parsed, link };
  }

  /** Keeps the answer as the newest read, dropping the oldest read beyond `CACHED_ANSWERS`. */
  private keep(key: string, answer: CachedAnswer): void {
    this.answers.delete(key);
    this.answers.set(key, answer);
    for (const oldest of this.answers.keys()) {
      if (this.answers.size <= CACHED_ANSWERS) break;
      this.answers.delete(oldest);
    }
  }

  /** The next page's URL, only on the API's own origin, so the token goes nowhere else. */
  private nextPageOf(link: string | null): URL | undefined {
    const next = /<([^>]+)>;\s*rel="next"/.exec(link ?? "")?.[1];
    if (next === undefined) return undefined;
    const url = new URL(next);
    if (url.origin !== new URL(this.urls.api).origin) {
      throw new GitHubApiFailure(`GitHub's next page is on another address (${url.origin}).`);
    }
    return url;
  }

  /** One request, recorded as a call that ends when the answer's headers arrive. */
  private call(of: CallFor, url: URL, init: RequestInit): Promise<Response> {
    return this.recorded(of, (sayOutcome) => this.send(url, init, sayOutcome));
  }

  private recorded<Result>(
    { operation, repository }: CallFor,
    work: (sayOutcome: SayOutcome) => Promise<Result>,
  ): Promise<Result> {
    const project = repository && { repository };
    return this.externalCalls.run({ service: "GitHub", operation, project }, work);
  }

  private async send(url: URL, init: RequestInit, sayOutcome: SayOutcome): Promise<Response> {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      });
      sayOutcome(outcomeOfHttp(response));
      return response;
    } catch (error) {
      // Said here: the failure thrown on keeps no cause to tell it by.
      sayOutcome(outcomeOfError(error));
      throw new GitHubUnreachable(
        `GitHub couldn't be reached at ${url.origin}: ${reasonOf(error)}`,
      );
    }
  }
}

/**
 * GitHub's answer at its token endpoint: the tokens, or its refusal in an `error` field, which it
 * gives whatever the status. Without one, a server error or rate limit says GitHub couldn't answer
 * now, which ends no sign-in: the refresh token was most likely never used.
 */
async function tokenAnswerOf(response: Response, askedFor: string): Promise<TokenAnswer> {
  const body: unknown = await response.json().catch(() => undefined);
  const refusal = refusalSchema.safeParse(body);
  if (refusal.success) return { kind: "refused", error: refusal.data.error };
  if (response.status >= 500 || response.status === 429) {
    throw new GitHubUnreachable(`GitHub couldn't answer ${askedFor} (HTTP ${response.status})`);
  }
  const parsed = userTokensSchema.safeParse(body);
  if (response.status !== 200 || !parsed.success) {
    throw new GitHubApiFailure(
      `GitHub's answer to ${askedFor} held no token (HTTP ${response.status}). Sign in again.`,
    );
  }
  const tokens = parsed.data;
  return {
    kind: "issued",
    tokens: {
      accessToken: tokens.access_token,
      accessTokenExpiresAt: secondsFromNow(tokens.expires_in),
      refreshToken: tokens.refresh_token,
      refreshTokenExpiresAt: secondsFromNow(tokens.refresh_token_expires_in),
    },
  };
}

function repositoryPathOf({ owner, name }: RepositoryOnGitHub): string {
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
}

function pullsPathOf(repository: RepositoryOnGitHub): string {
  return `${repositoryPathOf(repository)}/pulls`;
}

/** A refusal's `message`, which GitHub writes for the user; nothing else of its body. */
function refusalMessageOf(answer: unknown): string | undefined {
  return refusalMessageSchema.safeParse(answer).data?.message;
}

/** A read of `what` GitHub didn't answer, quoting GitHub's message when it refused it. */
function refusedRead(what: string, status: number, message: string | undefined): GitHubApiFailure {
  return new GitHubApiFailure(
    status === 403
      ? `GitHub refused to read ${what} (HTTP 403)${message ? `: ${message}` : "."}`
      : `GitHub didn't give ${what} (HTTP ${status}).`,
  );
}

/** Whether a job or a step failed; one cancelled or skipped didn't. */
function hasFailed({ conclusion }: { readonly conclusion?: string | null | undefined }): boolean {
  return conclusion === "failure" || conclusion === "timed_out";
}

function toFailedJob(job: JobRow): FailedJobOnGitHub {
  return {
    id: job.id,
    name: job.name,
    failedSteps: (job.steps ?? []).filter(hasFailed).map((step) => step.name),
    completedAt: job.completed_at ? new Date(job.completed_at) : null,
  };
}

function toWorkflowRun(run: z.infer<typeof workflowRunSchema>): WorkflowRunOnGitHub {
  return {
    id: run.id,
    workflowId: run.workflow_id,
    name: run.name ?? "",
    displayTitle: run.display_title ?? run.name ?? "",
    runNumber: run.run_number,
    runAttempt: run.run_attempt ?? 1,
    event: run.event,
    status: run.status ?? null,
    conclusion: run.conclusion ?? null,
    headBranch: run.head_branch ?? null,
    headSha: run.head_sha,
    url: run.html_url,
    runStartedAt: run.run_started_at ?? null,
    updatedAt: run.updated_at,
    createdAt: run.created_at ?? run.updated_at,
    actor: run.actor?.login ?? null,
  };
}

function runsPathOf(repository: RepositoryOnGitHub): string {
  return `${repositoryPathOf(repository)}/actions/runs`;
}

/** The messages of a refusal's validation errors, which GitHub writes for the user; nothing else of its body. */
function validationReasonsOf(answer: unknown): readonly string[] {
  return (validationErrorsSchema.safeParse(answer).data?.errors ?? []).flatMap((error) =>
    error.message === undefined ? [] : [error.message],
  );
}

function secondsFromNow(seconds: number | undefined): Date | undefined {
  return seconds === undefined ? undefined : new Date(Date.now() + seconds * 1000);
}

function conversionRefusal(status: number): string {
  if (status === 404) {
    return "GitHub no longer knows this registration code: a code is used once, within an hour. Register the App again.";
  }
  return `GitHub refused the registration code (HTTP ${status}). Register the App again.`;
}

function reasonOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  // fetch reports "fetch failed" and puts the network's reason in its cause.
  return error.cause instanceof Error ? error.cause.message : error.message;
}
