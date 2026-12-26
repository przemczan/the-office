import { createHash } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { z } from "zod";
import { outcomeOfError, outcomeOfHttp } from "../../../../platform/external-calls/call-outcome.js";
import type { ExternalOperation } from "../../../../platform/external-calls/external-call-names.js";
import {
  ExternalCalls,
  type SayOutcome,
} from "../../../../platform/external-calls/external-calls.js";
import type { RepositoryOnGitHub } from "../../domain/pull-request.js";
import { GitHubUnreachable } from "../../ports/github-api.js";
import type { RequestsLeft } from "../../ports/github-repository-api.js";

export const REST_HEADERS = {
  accept: "application/vnd.github+json",
  "x-github-api-version": "2022-11-28",
};

/** A call GitHub hasn't answered by then is given up, so a refresh can't hold up every git command. */
const CALL_TIMEOUT_MS = 30_000;

/** What a call is recorded as: its operation, and the repository that names its Project. */
export interface CallFor {
  readonly operation: ExternalOperation<"GitHub">;
  readonly repository?: RepositoryOnGitHub;
}

/** A refusal's `message`, which GitHub writes for the user, such as "Pull Request is not mergeable". */
const refusalMessageSchema = z.object({ message: z.string() });

/**
 * The requests to GitHub, each recorded as an external call, and how many of its hour's requests
 * each token has left, as GitHub last said
 * (docs.github.com/rest/using-the-rest-api/rate-limits-for-the-rest-api).
 */
@Injectable()
export class GitHubRequests {
  /** By the token's hash, so no token sits in a key. */
  private readonly left = new Map<string, RequestsLeft>();

  constructor(private readonly externalCalls: ExternalCalls) {}

  /** One request, recorded as a call that ends when the answer's headers arrive. */
  call(of: CallFor, url: URL, init: RequestInit): Promise<Response> {
    return this.recorded(of, (sayOutcome) => this.send(url, init, sayOutcome));
  }

  recorded<Result>(
    { operation, repository }: CallFor,
    work: (sayOutcome: SayOutcome) => Promise<Result>,
  ): Promise<Result> {
    const project = repository && { repository };
    return this.externalCalls.run({ service: "GitHub", operation, project }, work);
  }

  async send(url: URL, init: RequestInit, sayOutcome: SayOutcome): Promise<Response> {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      });
      sayOutcome(outcomeOfHttp(response));
      this.noteLeft(new Headers(init.headers).get("authorization"), response.headers);
      return response;
    } catch (error) {
      // Said here: the failure thrown on keeps no cause to tell it by.
      sayOutcome(outcomeOfError(error));
      throw new GitHubUnreachable(
        `GitHub couldn't be reached at ${url.origin}: ${reasonOf(error)}`,
      );
    }
  }

  /** Undefined until GitHub said it, and again once the hour it counted is over. */
  leftOf(accessToken: string): RequestsLeft | undefined {
    const left = this.left.get(keyOf(`Bearer ${accessToken}`));
    return left && left.resetsAt.getTime() > Date.now() ? left : undefined;
  }

  private noteLeft(authorization: string | null, headers: Headers): void {
    // Search and a few others are counted apart from the rest.
    if (authorization === null || (headers.get("x-ratelimit-resource") ?? "core") !== "core")
      return;
    const [limit, remaining, reset] = ["limit", "remaining", "reset"].map((name) =>
      Number(headers.get(`x-ratelimit-${name}`) ?? Number.NaN),
    ) as [number, number, number];
    if (![limit, remaining, reset].every(Number.isFinite)) return;
    // Tokens are renewed every few hours, so the ended ones go here.
    for (const [key, { resetsAt }] of this.left) {
      if (resetsAt.getTime() <= Date.now()) this.left.delete(key);
    }
    this.left.set(keyOf(authorization), {
      limit,
      remaining,
      resetsAt: new Date(reset * 1000),
    });
  }
}

function keyOf(authorization: string): string {
  return createHash("sha256").update(authorization).digest("base64url");
}

export function repositoryPathOf({ owner, name }: RepositoryOnGitHub): string {
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
}

/** A refusal's `message`, which GitHub writes for the user; nothing else of its body. */
export function refusalMessageOf(answer: unknown): string | undefined {
  return refusalMessageSchema.safeParse(answer).data?.message;
}

function reasonOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  // fetch reports "fetch failed" and puts the network's reason in its cause.
  return error.cause instanceof Error ? error.cause.message : error.message;
}
