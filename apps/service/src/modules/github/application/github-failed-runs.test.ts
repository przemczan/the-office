import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EventBus } from "../../../platform/events/event-bus.js";
import { externalCallsForTests } from "../../../platform/external-calls/external-calls.fixtures.js";
import { GitHubRequests } from "../adapters/github/github-requests.js";
import { GitHubRestApi } from "../adapters/github/github-rest-api.js";
import { GitHubAccessFailed, NotSignedInWithGitHub } from "../domain/github-repository.js";
import { FakeGitHub } from "../index.fixtures.js";
import { GitHubAppForTests } from "../ports/github-app-repository.fixtures.js";
import { GitHubSignInForTests } from "../ports/github-sign-in-repository.fixtures.js";
import { GitHubAccess } from "./github-access.js";
import { GitHubPullRequests } from "./github-pull-requests.js";
import { SignInChanges } from "./sign-in-changes.js";

const REPOSITORY = "office/tools";
const RUN = 11;
const JOB = 71;

let github: FakeGitHub;
let signIns: GitHubSignInForTests;
let pullRequests: GitHubPullRequests;
let token: string;
let remoteUrl: string;

beforeEach(async () => {
  github = await FakeGitHub.start();
  github.installations.install("office", [{ fullName: REPOSITORY }], {
    permissions: { contents: "read", actions: "read" },
  });
  github.runs.addRun(REPOSITORY, { id: RUN, conclusion: "failure", runAttempt: 2 });
  remoteUrl = `${github.urls.web}/${REPOSITORY}.git`;
  signIns = new GitHubSignInForTests();
  token = github.issueUserToken();
  signIns.signIn = {
    status: "signed-in",
    login: github.signedInUser,
    tokens: {
      accessToken: token,
      accessTokenExpiresAt: undefined,
      refreshToken: undefined,
      refreshTokenExpiresAt: undefined,
    },
  };
  const api = new GitHubRestApi(github.urls, new GitHubRequests(externalCallsForTests()));
  const access = new GitHubAccess(
    api,
    new GitHubAppForTests(),
    signIns,
    new EventBus(),
    new SignInChanges(),
    github.urls,
  );
  pullRequests = new GitHubPullRequests(api, access, github.urls);
});

afterEach(async () => {
  await github.close();
});

async function refusalOf(asked: Promise<unknown>): Promise<string> {
  const error = await asked.then(
    () => undefined,
    (refusal: unknown) => refusal,
  );
  expect(error).toBeInstanceOf(GitHubAccessFailed);
  return (error as GitHubAccessFailed).reason;
}

describe("the failed jobs of a GitHub Actions run", () => {
  it("are those of the attempt that failed or timed out, with their failed steps", async () => {
    github.jobs.addJob(REPOSITORY, RUN, { id: 70, name: "test, first attempt" });
    github.jobs.addJob(REPOSITORY, RUN, {
      id: JOB,
      name: "test",
      attempt: 2,
      completedAt: "2026-02-01T10:00:00Z",
      steps: [
        { name: "Check out", conclusion: "success" },
        { name: "Run the tests", conclusion: "failure" },
        { name: "Upload the report", conclusion: "skipped" },
        { name: "Clean up", conclusion: "timed_out" },
      ],
    });
    github.jobs.addJob(REPOSITORY, RUN, {
      id: 72,
      name: "e2e",
      attempt: 2,
      conclusion: "timed_out",
      completedAt: null,
    });
    for (const [index, conclusion] of ["success", "cancelled", "skipped", null].entries()) {
      github.jobs.addJob(REPOSITORY, RUN, {
        id: 80 + index,
        name: "other",
        attempt: 2,
        conclusion,
      });
    }

    await expect(pullRequests.failedJobs(remoteUrl, RUN, 2)).resolves.toEqual([
      {
        id: JOB,
        name: "test",
        failedSteps: ["Run the tests", "Clean up"],
        completedAt: new Date("2026-02-01T10:00:00Z"),
      },
      { id: 72, name: "e2e", failedSteps: [], completedAt: null },
    ]);
  });

  it("are found on every page of the jobs", async () => {
    for (let id = 100; id < 200; id += 1) {
      github.jobs.addJob(REPOSITORY, RUN, { id, name: "passes", conclusion: "success" });
    }
    github.jobs.addJob(REPOSITORY, RUN, { id: 200, name: "fails" });

    await expect(pullRequests.failedJobs(remoteUrl, RUN, 1)).resolves.toMatchObject([{ id: 200 }]);
  });

  it("can't be read of a run GitHub doesn't have, nor while signed out", async () => {
    await expect(refusalOf(pullRequests.failedJobs(remoteUrl, 999, 1))).resolves.toBe(
      "GitHub didn't list the jobs of run 999 of office/tools (HTTP 404).",
    );
    signIns.signIn = undefined;
    await expect(pullRequests.failedJobs(remoteUrl, RUN, 1)).rejects.toThrow(NotSignedInWithGitHub);
  });
});

describe("a job's log", () => {
  beforeEach(() => {
    github.jobs.addJob(REPOSITORY, RUN, { id: JOB, name: "test", log: "Run\n1 test failed\n" });
  });

  it("is read where GitHub redirects to, which never gets the user's token", async () => {
    await expect(pullRequests.jobLog(remoteUrl, JOB)).resolves.toBe("Run\n1 test failed\n");

    expect(github.jobLogHost.requests).toHaveLength(1);
    const [request] = github.jobLogHost.requests;
    expect(request?.headers).not.toHaveProperty("authorization");
    expect(request?.headers).not.toHaveProperty("cookie");
    expect(request?.headers).not.toHaveProperty("x-github-api-version");
    expect(JSON.stringify(request)).not.toContain(token);
  });

  it("is gone once GitHub deleted it", async () => {
    github.jobs.expireLog(JOB);

    await expect(refusalOf(pullRequests.jobLog(remoteUrl, JOB))).resolves.toBe(
      "GitHub no longer has the job's log.",
    );
    await expect(refusalOf(pullRequests.jobLog(remoteUrl, 999))).resolves.toBe(
      "GitHub no longer has the job's log.",
    );
  });

  it("is refused in GitHub's words without the App's Actions permission", async () => {
    github.installations.install("other", [{ fullName: "other/repo" }]);

    await expect(
      refusalOf(pullRequests.jobLog(`${github.urls.web}/other/repo.git`, JOB)),
    ).resolves.toBe(
      "GitHub refused to read the log of job 71 of other/repo (HTTP 403): Resource not accessible by integration",
    );
  });

  it("names neither the signed URL nor the token when its host refuses or can't be reached", async () => {
    github.jobLogHost.refusesWith = 403;
    const refused = await refusalOf(pullRequests.jobLog(remoteUrl, JOB));
    github.jobLogHost.refusesWith = 302;
    const redirected = await refusalOf(pullRequests.jobLog(remoteUrl, JOB));
    await github.jobLogHost.close();
    const unreachable = await refusalOf(pullRequests.jobLog(remoteUrl, JOB));

    const { host } = github.jobLogHost;
    expect(refused).toBe(
      `The job's log couldn't be downloaded: ${host}, where GitHub keeps it, refused it (HTTP 403).`,
    );
    expect(unreachable).toBe(`The job's log couldn't be downloaded from ${host} (ECONNREFUSED).`);
    for (const reason of [refused, redirected, unreachable]) {
      expect(reason).not.toContain("sig");
      expect(reason).not.toContain(token);
    }
  });
});

describe("the commit of a tag", () => {
  const COMMIT = "c".repeat(40);

  it("is the one its lightweight tag names, by the tag's exact name", async () => {
    github.workflows.addRef(REPOSITORY, { tag: "release/v1 #2", commit: COMMIT });

    await expect(pullRequests.tagCommit(remoteUrl, "release/v1 #2")).resolves.toBe(COMMIT);
    await expect(pullRequests.tagCommit(remoteUrl, "release/v1")).resolves.toBeUndefined();
    await expect(pullRequests.tagCommit(remoteUrl, "main")).resolves.toBeUndefined();
  });

  it("is the one its annotated tags lead to, given up when they don't end", async () => {
    github.workflows.addRef(REPOSITORY, { tag: "v1", commit: COMMIT, annotations: 1 });
    github.workflows.addRef(REPOSITORY, { tag: "v2", commit: COMMIT, annotations: 3 });
    github.workflows.addRef(REPOSITORY, { tag: "v3", commit: COMMIT, annotations: 50 });

    await expect(pullRequests.tagCommit(remoteUrl, "v1")).resolves.toBe(COMMIT);
    await expect(pullRequests.tagCommit(remoteUrl, "v2")).resolves.toBe(COMMIT);
    await expect(pullRequests.tagCommit(remoteUrl, "v3")).resolves.toBeUndefined();
  });
});
