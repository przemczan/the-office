import type { GitHubCiRunStatus } from "../domain/ci-run-status.js";
import type { RepositoryOnGitHub } from "../domain/pull-request.js";
import { GitHubApiFailure } from "./github-api.js";

/** How many of the hour's requests a token has left, as GitHub last said. */
export interface RequestsLeft {
  readonly limit: number;
  readonly remaining: number;
  readonly resetsAt: Date;
}

/** One page of a list; `nextPage` is null on the last. */
export interface PageOnGitHub<Item> {
  readonly items: readonly Item[];
  readonly nextPage: number | null;
}

/** A published release; drafts are left out. Times are ISO timestamps, here and below. */
export interface ReleaseInRepository {
  readonly tag: string;
  readonly name: string;
  /** Markdown. */
  readonly notes: string;
  readonly isPreRelease: boolean;
  readonly publishedAt: string;
  readonly author: string;
  readonly address: string;
}

export interface TagInRepository {
  readonly name: string;
  readonly commit: string;
}

export interface CommitInRepository {
  readonly id: string;
  readonly message: string;
  /** The author's name, without their email address. */
  readonly author: string;
  readonly at: string;
  readonly address: string;
}

export interface PullRequestInRepository {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly state: "open" | "closed" | "merged";
  readonly isDraft: boolean;
  readonly author: string;
  readonly labels: readonly string[];
  readonly from: string;
  readonly into: string;
  readonly openedAt: string;
  readonly closedAt: string | null;
  readonly mergedAt: string | null;
  readonly address: string;
}

export interface IssueInRepository {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly state: "open" | "closed";
  readonly author: string;
  readonly labels: readonly string[];
  readonly openedAt: string;
  readonly closedAt: string | null;
  readonly address: string;
}

export interface CiRunInRepository {
  readonly id: number;
  readonly name: string;
  readonly title: string;
  readonly number: number;
  readonly event: string;
  readonly branch: string | null;
  readonly commit: string;
  readonly state: GitHubCiRunStatus;
  readonly startedAt: string | null;
  readonly updatedAt: string;
  readonly address: string;
}

export interface EntryInRepository {
  readonly name: string;
  readonly path: string;
  readonly kind: "file" | "folder" | "link" | "submodule";
  readonly size: number;
}

export interface FileInRepository {
  readonly bytes: Uint8Array;
  readonly size: number;
}

export type ListedState = "open" | "closed" | "all";

/** GitHub refused a read with `status`; `isRequestLimit` when it was for its limit on requests. */
export class GitHubReadRefused extends GitHubApiFailure {
  constructor(
    readonly status: number,
    readonly isRequestLimit: boolean,
  ) {
    super(`GitHub refused the read (HTTP ${status}).`);
    this.name = "GitHubReadRefused";
  }
}

/**
 * Reading what a repository on GitHub holds, a page of 50 at a time, as the token's user. Each read
 * asks GitHub: nothing is kept here. A refusal is thrown as `GitHubReadRefused`.
 */
export abstract class GitHubRepositoryApi {
  /** Undefined while GitHub hasn't said it for this token's hour. */
  abstract requestsLeft(token: string): RequestsLeft | undefined;

  /** Whether the token's user sees the repository at all: a 404 doesn't tell. */
  abstract isSeen(token: string, repository: RepositoryOnGitHub): Promise<boolean>;

  abstract releases(
    token: string,
    repository: RepositoryOnGitHub,
    page: number,
  ): Promise<PageOnGitHub<ReleaseInRepository>>;

  abstract tags(
    token: string,
    repository: RepositoryOnGitHub,
    page: number,
  ): Promise<PageOnGitHub<TagInRepository>>;

  /** Those of `ref`, the default branch when left out, that changed `path`; none of an empty repository. */
  abstract commits(
    token: string,
    repository: RepositoryOnGitHub,
    of: { readonly ref?: string | undefined; readonly path?: string | undefined },
    page: number,
  ): Promise<PageOnGitHub<CommitInRepository>>;

  abstract pullRequests(
    token: string,
    repository: RepositoryOnGitHub,
    state: ListedState,
    page: number,
  ): Promise<PageOnGitHub<PullRequestInRepository>>;

  /** GitHub lists pull requests among them, which are left out, so a page may hold fewer. */
  abstract issues(
    token: string,
    repository: RepositoryOnGitHub,
    state: ListedState,
    page: number,
  ): Promise<PageOnGitHub<IssueInRepository>>;

  abstract ciRuns(
    token: string,
    repository: RepositoryOnGitHub,
    branch: string | undefined,
    page: number,
  ): Promise<PageOnGitHub<CiRunInRepository>>;

  /** Up to 1,000 of a folder's entries, the root's with ""; undefined when the path is no folder. */
  abstract entries(
    token: string,
    repository: RepositoryOnGitHub,
    folder: string,
    ref: string | undefined,
  ): Promise<readonly EntryInRepository[] | undefined>;

  /** Undefined when the path is no file; `"too-large"` over 1 MB, which GitHub gives no bytes of. */
  abstract file(
    token: string,
    repository: RepositoryOnGitHub,
    path: string,
    ref: string | undefined,
  ): Promise<FileInRepository | "too-large" | undefined>;
}
