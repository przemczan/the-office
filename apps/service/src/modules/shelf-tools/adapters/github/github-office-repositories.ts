import { Injectable } from "@nestjs/common";
import type { ShelfToolRepositoryAnswers } from "@the-office/contracts";
import {
  GitHubRepositoryReads,
  RepositoryNotRead,
  type RepositoryNotReadWhy,
} from "../../../github/index.js";
import type { RepositoryRead } from "../../domain/repository-read.js";
import { ToolCallRefused, type ToolCallRefusalCode } from "../../domain/tool-call.js";
import { OfficeRepositories } from "../../ports/office-repositories.js";

const REFUSAL_CODES: Readonly<Record<RepositoryNotReadWhy, ToolCallRefusalCode>> = {
  "not-on-github": "not-available",
  "not-signed-in": "not-available",
  "not-permitted": "not-available",
  "not-there": "not-available",
  "request-limit": "limit",
  "too-large": "limit",
  "bad-path": "wrong-call",
  "no-answer": "no-answer",
};

/** The contract's answers as they are before the wire: a page's number, and a file's bytes. */
type ContentRead = {
  readonly [Name in keyof ShelfToolRepositoryAnswers]: Name extends "repository.file"
    ? { readonly file: { readonly bytes: Uint8Array; readonly size: number } | null }
    : ShelfToolRepositoryAnswers[Name] extends { readonly next: string | null }
      ? Omit<ShelfToolRepositoryAnswers[Name], "next"> & { readonly nextPage: number | null }
      : ShelfToolRepositoryAnswers[Name];
};

@Injectable()
export class GitHubOfficeRepositories extends OfficeRepositories {
  constructor(private readonly reads: GitHubRepositoryReads) {
    super();
  }

  nameOf(repositoryUrl: string): string | undefined {
    return this.reads.nameOf(repositoryUrl);
  }

  async read(repositoryUrl: string, asked: RepositoryRead): Promise<object> {
    try {
      return await this.contentOf(repositoryUrl, asked);
    } catch (error) {
      if (!(error instanceof RepositoryNotRead)) throw error;
      throw new ToolCallRefused(REFUSAL_CODES[error.why], error.message);
    }
  }

  private async contentOf(
    url: string,
    asked: RepositoryRead,
  ): Promise<ContentRead[RepositoryRead["call"]]> {
    switch (asked.call) {
      case "repository.releases": {
        const { items, nextPage } = await this.reads.releases(url, asked.page);
        return { releases: items, nextPage } satisfies ContentRead[typeof asked.call];
      }
      case "repository.tags": {
        const { items, nextPage } = await this.reads.tags(url, asked.page);
        return { tags: items, nextPage } satisfies ContentRead[typeof asked.call];
      }
      case "repository.commits": {
        const { ref, path, page } = asked;
        const { items, nextPage } = await this.reads.commits(url, { ref, path }, page);
        return { commits: items, nextPage } satisfies ContentRead[typeof asked.call];
      }
      case "repository.pull-requests": {
        const { items, nextPage } = await this.reads.pullRequests(url, asked.state, asked.page);
        return { pullRequests: items, nextPage } satisfies ContentRead[typeof asked.call];
      }
      case "repository.issues": {
        const { items, nextPage } = await this.reads.issues(url, asked.state, asked.page);
        return { issues: items, nextPage } satisfies ContentRead[typeof asked.call];
      }
      case "repository.ci-runs": {
        const { items, nextPage } = await this.reads.ciRuns(url, asked.branch, asked.page);
        return { ciRuns: items, nextPage } satisfies ContentRead[typeof asked.call];
      }
      case "repository.files": {
        const entries = await this.reads.entries(url, asked.folder, asked.ref);
        return { entries } satisfies ContentRead[typeof asked.call];
      }
      case "repository.file": {
        const file = await this.reads.file(url, asked.path, asked.ref);
        return { file } satisfies ContentRead[typeof asked.call];
      }
    }
  }
}
