import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { GitHubSignedOut } from "../domain/github-events.js";
import {
  GitHubAccessFailed,
  NotSignedInWithGitHub,
  type GitHubRepository,
} from "../domain/github-repository.js";
import { needsRefresh, usableRefreshToken, type KeptSignIn } from "../domain/sign-in.js";
import {
  GitHubApi,
  GitHubApiFailure,
  GitHubUnreachable,
  type TokenAnswer,
} from "../ports/github-api.js";
import { GitHubAppRepository } from "../ports/github-app-repository.js";
import { GitHubSignInRepository } from "../ports/github-sign-in-repository.js";
import { refusalReason } from "./github-sign-in.js";
import { GitHubUrls } from "./github-urls.js";
import { SignInChanges } from "./sign-in-changes.js";

type SignedIn = Extract<KeptSignIn, { status: "signed-in" }>;

/** The user signed in with GitHub, as what asks GitHub for them needs it. */
export type SignedInAccess = Pick<
  GitHubAccess,
  "forRound" | "isSignedIn" | "signedInLogin" | "userToken"
>;

/**
 * GitHub as the signed-in user: their token for one command, refreshed first when it is about to
 * expire, and the repositories the App is installed on. A refresh GitHub refuses signs the user out,
 * saying why; the token before it is never used again, since GitHub has ended it.
 */
@Injectable()
export class GitHubAccess {
  constructor(
    private readonly api: GitHubApi,
    private readonly apps: GitHubAppRepository,
    private readonly signIns: GitHubSignInRepository,
    private readonly events: EventBus,
    private readonly changes: SignInChanges,
    private readonly urls: GitHubUrls,
  ) {}

  /** GitHub's website, whose https remotes the user token is for. */
  get webUrl(): string {
    return this.urls.web;
  }

  /** GitHub's REST API, which publishes GitHub's ssh host keys. */
  get apiUrl(): string {
    return this.urls.api;
  }

  /** Whether the user is signed in, without reading or refreshing the token. */
  async isSignedIn(): Promise<boolean> {
    return (await this.signIns.read())?.status === "signed-in";
  }

  /** The login of the user signed in, without reading or refreshing the token; undefined while signed out. */
  async signedInLogin(): Promise<string | undefined> {
    const kept = await this.signIns.read();
    return kept?.status === "signed-in" ? kept.login : undefined;
  }

  /**
   * The user token for one command, or undefined while signed out, which a refused refresh makes
   * the user. Read in turn with refreshes and sign-in changes, so a caller waiting on a refresh gets
   * its token rather than the one it ended. Throws `GitHubAccessFailed` when GitHub can't be reached
   * to refresh it; the sign-in is kept, since GitHub may not have seen the refresh.
   */
  async userToken(): Promise<string | undefined> {
    return (await this.inUse())?.tokens.accessToken;
  }

  /** This access for one round of a watch (`GitHubAccessOfRound`); what a user asks never uses it. */
  forRound(): SignedInAccess {
    return new GitHubAccessOfRound(() => this.inUse());
  }

  /**
   * The repositories of the App's installations the user can reach. Throws
   * `NotSignedInWithGitHub` while signed out and `GitHubAccessFailed` when GitHub fails.
   */
  async repositories(): Promise<readonly GitHubRepository[]> {
    const token = await this.userToken();
    if (token === undefined) throw new NotSignedInWithGitHub();
    return this.api.repositoriesOf(token).catch(failedAccess);
  }

  /** The sign-in with a token to use now, as `userToken` says. */
  private inUse(): Promise<SignedIn | undefined> {
    return this.changes.run(async () => {
      const kept = await this.signIns.read();
      if (kept?.status !== "signed-in") return undefined;
      return needsRefresh(kept.tokens, new Date()) ? this.refresh(kept) : kept;
    });
  }

  private async refresh(signedIn: SignedIn): Promise<SignedIn | undefined> {
    const refreshToken = usableRefreshToken(signedIn.tokens, new Date());
    if (refreshToken === undefined) {
      return this.signOutBecause(
        "The sign-in to GitHub ended: it can't be renewed after six months unused. Sign in again.",
      );
    }
    const app = await this.apps.read();
    if (app === undefined) {
      return this.signOutBecause("The GitHub App is no longer registered. Register it again.");
    }
    let answer: TokenAnswer;
    try {
      answer = await this.api.refreshUserToken(app, refreshToken);
    } catch (error) {
      if (error instanceof GitHubUnreachable) {
        throw new GitHubAccessFailed(
          `${error.message}. The GitHub token couldn't be renewed; try again once GitHub can be reached.`,
        );
      }
      if (error instanceof GitHubApiFailure) return this.signOutBecause(error.message);
      throw error;
    }
    if (answer.kind === "refused") return this.signOutBecause(refreshRefusalReason(answer.error));
    const renewed = { ...signedIn, tokens: answer.tokens };
    await this.keepRenewed(renewed);
    return renewed;
  }

  /**
   * Keeps the renewed tokens. A failure is said in words of its own: the store's error may quote
   * what it was writing, the tokens, and its words reach git's output.
   */
  private async keepRenewed(signedIn: SignedIn): Promise<void> {
    try {
      await this.signIns.replace(signedIn);
    } catch {
      throw new GitHubAccessFailed(
        "The renewed GitHub token couldn't be kept. Try again; sign in again if it keeps failing.",
      );
    }
  }

  private async signOutBecause(text: string): Promise<undefined> {
    const reason = { text };
    await this.signIns.replace({ status: "signed-out", reason });
    await this.events.publish(new GitHubSignedOut(reason));
    return undefined;
  }
}

/**
 * The sign-in read once for one round of a watch, at its first use, signed out or not: a sign-in or
 * sign-out during the round counts from the next. Never kept past the round. A token about to
 * expire is read again, and refreshed, by the same margin as everyone's: whoever refreshed it
 * first ended it, so the round never goes on with one GitHub has replaced. A read or refresh that
 * failed isn't kept, so the round's next use tries again.
 */
class GitHubAccessOfRound implements SignedInAccess {
  private read: { readonly signedIn: SignedIn | undefined } | undefined;

  constructor(private readonly inUse: () => Promise<SignedIn | undefined>) {}

  forRound(): SignedInAccess {
    return this;
  }

  async isSignedIn(): Promise<boolean> {
    return (await this.current()) !== undefined;
  }

  async signedInLogin(): Promise<string | undefined> {
    return (await this.current())?.login;
  }

  async userToken(): Promise<string | undefined> {
    return (await this.current())?.tokens.accessToken;
  }

  private async current(): Promise<SignedIn | undefined> {
    const signedIn = this.read?.signedIn;
    const expiring = signedIn !== undefined && needsRefresh(signedIn.tokens, new Date());
    if (this.read === undefined || expiring) this.read = { signedIn: await this.inUse() };
    return this.read.signedIn;
  }
}

/** A call to GitHub that failed, as the `GitHubAccessFailed` callers of the module get. */
export function failedAccess(error: unknown): never {
  if (error instanceof GitHubApiFailure) throw new GitHubAccessFailed(error.message);
  throw error;
}

/** GitHub's `error` codes refusing a refresh, in the user's words. */
function refreshRefusalReason(error: string): string {
  switch (error) {
    case "bad_refresh_token":
      return "GitHub no longer accepts the sign-in: it was revoked on GitHub, or went unused for six months. Sign in again.";
    case "incorrect_client_credentials":
      return refusalReason(error);
    default:
      return `GitHub refused to renew the sign-in (${error}). Sign in again.`;
  }
}
