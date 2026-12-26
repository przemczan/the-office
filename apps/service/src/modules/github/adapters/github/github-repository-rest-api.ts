import { Injectable } from "@nestjs/common";
import { z } from "zod";
import type { ExternalOperation } from "../../../../platform/external-calls/external-call-names.js";
import { gitHubUrl, GitHubUrls } from "../../application/github-urls.js";
import { ciRunStatusOf } from "../../domain/ci-run-status.js";
import type { RepositoryOnGitHub } from "../../domain/pull-request.js";
import { GitHubApiFailure } from "../../ports/github-api.js";
import {
  GitHubReadRefused,
  GitHubRepositoryApi,
  type CiRunInRepository,
  type CommitInRepository,
  type EntryInRepository,
  type FileInRepository,
  type IssueInRepository,
  type ListedState,
  type PageOnGitHub,
  type PullRequestInRepository,
  type ReleaseInRepository,
  type RequestsLeft,
  type TagInRepository,
} from "../../ports/github-repository-api.js";
import {
  GitHubRequests,
  refusalMessageOf,
  repositoryPathOf,
  REST_HEADERS,
} from "./github-requests.js";

const PAGE_SIZE = "50";

/** The largest file the contents API gives the bytes of, and so the largest read. */
const FILE_MAX_BYTES = 1024 * 1024;

/** GitHub's stand-in for a user who was deleted. */
const DELETED_USER = "ghost";

const authorSchema = z
  .object({ login: z.string() })
  .nullish()
  .transform((user) => user?.login ?? DELETED_USER);

const labelsSchema = z
  .array(z.union([z.string(), z.object({ name: z.string().nullish() })]))
  .transform((labels) =>
    labels.flatMap((label) =>
      typeof label === "string" ? [label] : label.name ? [label.name] : [],
    ),
  );

const releaseSchema = z.object({
  tag_name: z.string(),
  name: z.string().nullish(),
  body: z.string().nullish(),
  draft: z.boolean(),
  prerelease: z.boolean(),
  published_at: z.string().nullish(),
  author: authorSchema,
  html_url: z.string(),
});

const tagSchema = z.object({ name: z.string(), commit: z.object({ sha: z.string() }) });

const commitSchema = z.object({
  sha: z.string(),
  html_url: z.string(),
  commit: z.object({
    message: z.string(),
    author: z.object({ name: z.string(), date: z.string() }),
  }),
});

const pullRequestSchema = z.object({
  number: z.number().int(),
  title: z.string(),
  body: z.string().nullish(),
  state: z.enum(["open", "closed"]),
  draft: z.boolean().nullish(),
  user: authorSchema,
  labels: labelsSchema,
  head: z.object({ ref: z.string() }),
  base: z.object({ ref: z.string() }),
  created_at: z.string(),
  closed_at: z.string().nullish(),
  merged_at: z.string().nullish(),
  html_url: z.string(),
});

const issueSchema = z.object({
  number: z.number().int(),
  title: z.string(),
  body: z.string().nullish(),
  state: z.enum(["open", "closed"]),
  user: authorSchema,
  labels: labelsSchema,
  created_at: z.string(),
  closed_at: z.string().nullish(),
  html_url: z.string(),
  pull_request: z.unknown().optional(),
});

const ciRunsSchema = z.object({
  workflow_runs: z.array(
    z.object({
      id: z.number().int(),
      name: z.string().nullish(),
      display_title: z.string().nullish(),
      run_number: z.number().int(),
      event: z.string(),
      head_branch: z.string().nullish(),
      head_sha: z.string(),
      status: z.string().nullish(),
      conclusion: z.string().nullish(),
      run_started_at: z.string().nullish(),
      updated_at: z.string(),
      html_url: z.string(),
    }),
  ),
});

const ENTRY_KINDS = {
  file: "file",
  dir: "folder",
  symlink: "link",
  submodule: "submodule",
} as const;

// zod drops the other keys: a private file's `download_url` carries a token.
const entriesSchema = z.array(
  z.object({
    name: z.string(),
    path: z.string(),
    type: z.enum(["file", "dir", "symlink", "submodule"]),
    size: z.number().int().nonnegative(),
  }),
);

const fileSchema = z.object({
  type: z.literal("file"),
  size: z.number().int().nonnegative(),
  encoding: z.string(),
  content: z.string(),
});

interface Answer<T> {
  readonly parsed: T;
  readonly hasNext: boolean;
}

/** GitHub's REST API (docs.github.com/rest) for what a repository holds. */
@Injectable()
export class GitHubRepositoryRestApi extends GitHubRepositoryApi {
  constructor(
    private readonly urls: GitHubUrls,
    private readonly requests: GitHubRequests,
  ) {
    super();
  }

  requestsLeft(token: string): RequestsLeft | undefined {
    return this.requests.leftOf(token);
  }

  async isSeen(token: string, repository: RepositoryOnGitHub): Promise<boolean> {
    try {
      await this.read("read repository", token, repository, "", {}, z.unknown());
      return true;
    } catch (error) {
      if (error instanceof GitHubReadRefused && error.status === 404) return false;
      throw error;
    }
  }

  async releases(
    token: string,
    repository: RepositoryOnGitHub,
    page: number,
  ): Promise<PageOnGitHub<ReleaseInRepository>> {
    const listed = await this.page(
      "list releases",
      token,
      repository,
      "/releases",
      {},
      page,
      z.array(releaseSchema),
    );
    return {
      nextPage: listed.nextPage,
      items: listed.parsed.flatMap((release) =>
        release.draft || !release.published_at
          ? []
          : [
              {
                tag: release.tag_name,
                name: release.name || release.tag_name,
                notes: release.body ?? "",
                isPreRelease: release.prerelease,
                publishedAt: release.published_at,
                author: release.author,
                address: release.html_url,
              },
            ],
      ),
    };
  }

  async tags(
    token: string,
    repository: RepositoryOnGitHub,
    page: number,
  ): Promise<PageOnGitHub<TagInRepository>> {
    const listed = await this.page(
      "list tags",
      token,
      repository,
      "/tags",
      {},
      page,
      z.array(tagSchema),
    );
    return {
      nextPage: listed.nextPage,
      items: listed.parsed.map(({ name, commit }) => ({ name, commit: commit.sha })),
    };
  }

  async commits(
    token: string,
    repository: RepositoryOnGitHub,
    { ref, path }: { readonly ref?: string | undefined; readonly path?: string | undefined },
    page: number,
  ): Promise<PageOnGitHub<CommitInRepository>> {
    try {
      const listed = await this.page(
        "list commits",
        token,
        repository,
        "/commits",
        { sha: ref, path },
        page,
        z.array(commitSchema),
      );
      return {
        nextPage: listed.nextPage,
        items: listed.parsed.map(({ sha, html_url, commit }) => ({
          id: sha,
          message: commit.message,
          author: commit.author.name,
          at: commit.author.date,
          address: html_url,
        })),
      };
    } catch (error) {
      // GitHub's 409 for a repository with no commit yet.
      if (error instanceof GitHubReadRefused && error.status === 409) {
        return { items: [], nextPage: null };
      }
      throw error;
    }
  }

  async pullRequests(
    token: string,
    repository: RepositoryOnGitHub,
    state: ListedState,
    page: number,
  ): Promise<PageOnGitHub<PullRequestInRepository>> {
    const listed = await this.page(
      "list pull requests",
      token,
      repository,
      "/pulls",
      { state },
      page,
      z.array(pullRequestSchema),
    );
    return {
      nextPage: listed.nextPage,
      items: listed.parsed.map((pull) => ({
        number: pull.number,
        title: pull.title,
        body: pull.body ?? "",
        state: pull.merged_at ? "merged" : pull.state,
        isDraft: pull.draft ?? false,
        author: pull.user,
        labels: pull.labels,
        from: pull.head.ref,
        into: pull.base.ref,
        openedAt: pull.created_at,
        closedAt: pull.closed_at ?? null,
        mergedAt: pull.merged_at ?? null,
        address: pull.html_url,
      })),
    };
  }

  async issues(
    token: string,
    repository: RepositoryOnGitHub,
    state: ListedState,
    page: number,
  ): Promise<PageOnGitHub<IssueInRepository>> {
    const listed = await this.page(
      "list issues",
      token,
      repository,
      "/issues",
      { state },
      page,
      z.array(issueSchema),
    );
    return {
      nextPage: listed.nextPage,
      items: listed.parsed
        .filter((issue) => issue.pull_request === undefined)
        .map((issue) => ({
          number: issue.number,
          title: issue.title,
          body: issue.body ?? "",
          state: issue.state,
          author: issue.user,
          labels: issue.labels,
          openedAt: issue.created_at,
          closedAt: issue.closed_at ?? null,
          address: issue.html_url,
        })),
    };
  }

  async ciRuns(
    token: string,
    repository: RepositoryOnGitHub,
    branch: string | undefined,
    page: number,
  ): Promise<PageOnGitHub<CiRunInRepository>> {
    const listed = await this.page(
      "list CI runs",
      token,
      repository,
      "/actions/runs",
      { branch },
      page,
      ciRunsSchema,
    );
    return {
      nextPage: listed.nextPage,
      items: listed.parsed.workflow_runs.map((run) => ({
        id: run.id,
        name: run.name ?? "",
        title: run.display_title ?? run.name ?? "",
        number: run.run_number,
        event: run.event,
        branch: run.head_branch ?? null,
        commit: run.head_sha,
        state: ciRunStatusOf(run.status ?? null, run.conclusion ?? null),
        startedAt: run.run_started_at ?? null,
        updatedAt: run.updated_at,
        address: run.html_url,
      })),
    };
  }

  async entries(
    token: string,
    repository: RepositoryOnGitHub,
    folder: string,
    ref: string | undefined,
  ): Promise<readonly EntryInRepository[] | undefined> {
    const contents = await this.contents(token, repository, folder, ref);
    if (!Array.isArray(contents)) return undefined;
    return understood(entriesSchema, contents).map(({ name, path, type, size }) => ({
      name,
      path,
      kind: ENTRY_KINDS[type],
      size,
    }));
  }

  async file(
    token: string,
    repository: RepositoryOnGitHub,
    path: string,
    ref: string | undefined,
  ): Promise<FileInRepository | "too-large" | undefined> {
    const contents = await this.contents(token, repository, path, ref);
    const { type } = z.object({ type: z.string() }).safeParse(contents).data ?? {};
    if (type !== "file") return undefined;
    const { size, encoding, content } = understood(fileSchema, contents);
    if (size > FILE_MAX_BYTES || encoding !== "base64") return "too-large";
    return { bytes: Buffer.from(content, "base64"), size };
  }

  /** What GitHub answers for a path: a folder's list, or the one thing there. */
  private async contents(
    token: string,
    repository: RepositoryOnGitHub,
    path: string,
    ref: string | undefined,
  ): Promise<unknown> {
    // docs.github.com/rest/repos/contents#get-repository-content
    const encoded = path === "" ? "" : `/${path.split("/").map(encodeURIComponent).join("/")}`;
    return (
      await this.read("read file", token, repository, `/contents${encoded}`, { ref }, z.unknown())
    ).parsed;
  }

  private async page<T>(
    operation: ExternalOperation<"GitHub">,
    token: string,
    repository: RepositoryOnGitHub,
    path: string,
    query: Readonly<Record<string, string | undefined>>,
    page: number,
    schema: z.ZodType<T>,
  ): Promise<{ readonly parsed: T; readonly nextPage: number | null }> {
    const paged = { ...query, per_page: PAGE_SIZE, page: String(page) };
    const { parsed, hasNext } = await this.read(operation, token, repository, path, paged, schema);
    return { parsed, nextPage: hasNext ? page + 1 : null };
  }

  /** One GET below the repository; the failure thrown names GitHub's status alone. */
  private async read<T>(
    operation: ExternalOperation<"GitHub">,
    token: string,
    repository: RepositoryOnGitHub,
    path: string,
    query: Readonly<Record<string, string | undefined>>,
    schema: z.ZodType<T>,
  ): Promise<Answer<T>> {
    const url = gitHubUrl(this.urls.api, `${repositoryPathOf(repository)}${path}`);
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(name, value);
    }
    const response = await this.requests.call({ operation, repository }, url, {
      headers: { ...REST_HEADERS, authorization: `Bearer ${token}` },
    });
    if (response.status !== 200) {
      const refusal: unknown = await response.json().catch(() => undefined);
      throw new GitHubReadRefused(
        response.status,
        isRequestLimit(response, refusalMessageOf(refusal)),
      );
    }
    return {
      parsed: understood(schema, await response.json().catch(() => undefined)),
      hasNext: /;\s*rel="next"/.test(response.headers.get("link") ?? ""),
    };
  }
}

function understood<T>(schema: z.ZodType<T>, body: unknown): T {
  const { success, data } = schema.safeParse(body);
  if (!success) throw new GitHubApiFailure("GitHub's answer wasn't one The Office understands.");
  return data;
}

/**
 * docs.github.com/rest/using-the-rest-api/rate-limits-for-the-rest-api#exceeding-the-rate-limit:
 * a secondary limit may come with neither header, told from a missing permission by its message.
 */
function isRequestLimit({ status, headers }: Response, message = ""): boolean {
  if (status === 429) return true;
  return (
    status === 403 &&
    (headers.get("x-ratelimit-remaining") === "0" ||
      headers.has("retry-after") ||
      /rate limit/i.test(message))
  );
}
