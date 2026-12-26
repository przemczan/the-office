import { Injectable } from "@nestjs/common";
import { GitHubAccessFailed } from "../domain/github-repository.js";
import {
  fullNameOf,
  repositoryOnGitHubOf,
  type RepositoryOnGitHub,
} from "../domain/pull-request.js";
import { RepositoryNotRead } from "../domain/repository-not-read.js";
import { GitHubApiFailure } from "../ports/github-api.js";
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
  type TagInRepository,
} from "../ports/github-repository-api.js";
import { GitHubAccess } from "./github-access.js";
import { GitHubUrls } from "./github-urls.js";

/** The share of the hour's requests kept for The Office's own work, such as Publish and CI. */
const KEPT_SHARE = 1 / 5;

const SIGN_IN_AGAIN =
  "The Office's sign-in to GitHub doesn't work any more. A user signs in again in Settings › Office identity.";

/**
 * What a remote's repository on GitHub holds, read as the signed-in user for a Shelf tool
 * (spec §2.19.1, "Repository"). Every read throws `RepositoryNotRead` when there is nothing to
 * give, and asks nothing of GitHub once under a fifth of the hour's requests is left.
 */
@Injectable()
export class GitHubRepositoryReads {
  constructor(
    private readonly api: GitHubRepositoryApi,
    private readonly access: GitHubAccess,
    private readonly urls: GitHubUrls,
  ) {}

  /** `owner/name`; undefined for a remote that isn't on GitHub. */
  nameOf(remoteUrl: string): string | undefined {
    const repository = repositoryOnGitHubOf(remoteUrl, this.urls.web);
    return repository && fullNameOf(repository);
  }

  releases(remoteUrl: string, page: number): Promise<PageOnGitHub<ReleaseInRepository>> {
    return this.read(remoteUrl, (token, repository) => this.api.releases(token, repository, page));
  }

  tags(remoteUrl: string, page: number): Promise<PageOnGitHub<TagInRepository>> {
    return this.read(remoteUrl, (token, repository) => this.api.tags(token, repository, page));
  }

  commits(
    remoteUrl: string,
    of: { readonly ref?: string | undefined; readonly path?: string | undefined },
    page: number,
  ): Promise<PageOnGitHub<CommitInRepository>> {
    return this.read(remoteUrl, (token, repository) =>
      this.api.commits(token, repository, of, page),
    );
  }

  pullRequests(
    remoteUrl: string,
    state: ListedState,
    page: number,
  ): Promise<PageOnGitHub<PullRequestInRepository>> {
    return this.read(remoteUrl, (token, repository) =>
      this.api.pullRequests(token, repository, state, page),
    );
  }

  issues(
    remoteUrl: string,
    state: ListedState,
    page: number,
  ): Promise<PageOnGitHub<IssueInRepository>> {
    return this.read(remoteUrl, (token, repository) =>
      this.api.issues(token, repository, state, page),
    );
  }

  ciRuns(
    remoteUrl: string,
    branch: string | undefined,
    page: number,
  ): Promise<PageOnGitHub<CiRunInRepository>> {
    return this.read(remoteUrl, (token, repository) =>
      this.api.ciRuns(token, repository, branch, page),
    );
  }

  /** A folder's entries, the root's with ""; null when there is no such folder. */
  async entries(
    remoteUrl: string,
    folder: string,
    ref?: string,
  ): Promise<readonly EntryInRepository[] | null> {
    if (folder !== "") refuseBadPath(folder);
    return this.orNull(remoteUrl, (token, repository) =>
      this.api.entries(token, repository, folder, ref),
    );
  }

  /** A file of at most 1 MB; null when there is no such file. */
  async file(remoteUrl: string, path: string, ref?: string): Promise<FileInRepository | null> {
    refuseBadPath(path);
    const file = await this.orNull(remoteUrl, (token, repository) =>
      this.api.file(token, repository, path, ref),
    );
    if (file === "too-large") {
      throw new RepositoryNotRead(
        "too-large",
        `${path} is larger than 1 MB, the most a read gives.`,
      );
    }
    return file;
  }

  private async orNull<Found>(
    remoteUrl: string,
    ask: (token: string, repository: RepositoryOnGitHub) => Promise<Found | undefined>,
  ): Promise<Found | null> {
    try {
      return (await this.read(remoteUrl, ask)) ?? null;
    } catch (error) {
      if (error instanceof RepositoryNotRead && error.why === "not-there") return null;
      throw error;
    }
  }

  private async read<Found>(
    remoteUrl: string,
    ask: (token: string, repository: RepositoryOnGitHub) => Promise<Found>,
  ): Promise<Found> {
    const repository = repositoryOnGitHubOf(remoteUrl, this.urls.web);
    if (repository === undefined) {
      throw new RepositoryNotRead("not-on-github", "This Project's repository isn't on GitHub.");
    }
    const token = await this.token();
    const left = this.api.requestsLeft(token);
    if (left && left.remaining < left.limit * KEPT_SHARE) {
      throw new RepositoryNotRead(
        "request-limit",
        "The Office keeps the rest of this hour's GitHub requests for its own work. Try again within the hour.",
      );
    }
    try {
      return await ask(token, repository);
    } catch (error) {
      throw await this.whyNotRead(error, token, repository);
    }
  }

  private async token(): Promise<string> {
    let token: string | undefined;
    try {
      token = await this.access.userToken();
    } catch (error) {
      // The sign-in is kept, so it isn't what a user puts right.
      if (error instanceof GitHubAccessFailed) {
        throw new RepositoryNotRead(
          "no-answer",
          "The Office's sign-in to GitHub couldn't be renewed just now. Try again later.",
        );
      }
      throw error;
    }
    if (token === undefined) {
      throw new RepositoryNotRead(
        "not-signed-in",
        "The Office isn't signed in with GitHub. A user signs in in Settings › Office identity.",
      );
    }
    return token;
  }

  private async whyNotRead(
    error: unknown,
    token: string,
    repository: RepositoryOnGitHub,
  ): Promise<unknown> {
    if (!(error instanceof GitHubApiFailure)) return error;
    const name = fullNameOf(repository);
    if (!(error instanceof GitHubReadRefused)) {
      return new RepositoryNotRead("no-answer", "GitHub didn't answer. Try again later.");
    }
    if (error.isRequestLimit) {
      return new RepositoryNotRead(
        "request-limit",
        "GitHub takes no more requests from The Office for now. Try again later.",
      );
    }
    switch (error.status) {
      case 401:
        return new RepositoryNotRead("not-signed-in", SIGN_IN_AGAIN);
      case 403:
        return new RepositoryNotRead(
          "not-permitted",
          `The Office's sign-in to GitHub lacks the permission to read this of ${name}. Settings › Office identity shows what is missing.`,
        );
      case 404:
        return this.whyNotFound(token, repository);
      case 410:
        return new RepositoryNotRead("not-there", `${name} has this switched off on GitHub.`);
      default:
        return new RepositoryNotRead(
          "no-answer",
          `GitHub didn't give what was asked of ${name} (HTTP ${error.status}).`,
        );
    }
  }

  /** GitHub answers 404 for what isn't there and for what the sign-in may not see alike. */
  private async whyNotFound(token: string, repository: RepositoryOnGitHub): Promise<unknown> {
    const name = fullNameOf(repository);
    try {
      if (await this.api.isSeen(token, repository)) {
        return new RepositoryNotRead("not-there", `${name} has nothing there on GitHub.`);
      }
    } catch (error) {
      // Only another status than 404 comes here, so this asks no more.
      return this.whyNotRead(error, token, repository);
    }
    return new RepositoryNotRead(
      "not-permitted",
      `The Office's sign-in to GitHub can't read ${name}. The GitHub App may not be installed on it.`,
    );
  }
}

/** "." and ".." are resolved in a URL, so they would reach another address of GitHub's API. */
function refuseBadPath(path: string): void {
  if (path.split("/").some((name) => name === "" || name === "." || name === "..")) {
    throw new RepositoryNotRead(
      "bad-path",
      'A path in a repository goes from its root, such as "docs/README.md", with no "." or "..".',
    );
  }
}
