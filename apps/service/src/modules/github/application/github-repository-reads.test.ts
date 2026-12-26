import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EventBus } from "../../../platform/events/event-bus.js";
import { externalCallsForTests } from "../../../platform/external-calls/external-calls.fixtures.js";
import { FAKE_DOWNLOAD_TOKEN } from "../adapters/github/fake-github-repository-contents.fixtures.js";
import { GitHubRepositoryRestApi } from "../adapters/github/github-repository-rest-api.js";
import { GitHubRequests } from "../adapters/github/github-requests.js";
import { GitHubRestApi } from "../adapters/github/github-rest-api.js";
import { GitHubAccessFailed } from "../domain/github-repository.js";
import { FakeGitHub } from "../index.fixtures.js";
import { GitHubAppForTests } from "../ports/github-app-repository.fixtures.js";
import { GitHubSignInForTests } from "../ports/github-sign-in-repository.fixtures.js";
import { GitHubAccess } from "./github-access.js";
import { GitHubRepositoryReads } from "./github-repository-reads.js";
import { SignInChanges } from "./sign-in-changes.js";

const TOOLS = "office/tools";

let github: FakeGitHub;
let signIns: GitHubSignInForTests;
let reads: GitHubRepositoryReads;
let remote: string;

beforeEach(async () => {
  github = await FakeGitHub.start();
  github.installations.install("office", [{ fullName: TOOLS, private: true }]);
  remote = `${github.urls.web}/${TOOLS}.git`;
  const requests = new GitHubRequests(externalCallsForTests());
  signIns = new GitHubSignInForTests();
  const access = new GitHubAccess(
    new GitHubRestApi(github.urls, requests),
    new GitHubAppForTests(),
    signIns,
    new EventBus(),
    new SignInChanges(),
    github.urls,
  );
  reads = new GitHubRepositoryReads(
    new GitHubRepositoryRestApi(github.urls, requests),
    access,
    github.urls,
  );
  signIns.signIn = {
    status: "signed-in",
    login: github.signedInUser,
    tokens: {
      accessToken: github.issueUserToken(),
      accessTokenExpiresAt: undefined,
      refreshToken: undefined,
      refreshTokenExpiresAt: undefined,
    },
  };
});

afterEach(async () => {
  await github.close();
});

describe("reading what a repository on GitHub holds", () => {
  it("lists the releases without the drafts, 50 a page", async () => {
    for (let number = 1; number <= 51; number += 1) {
      github.contents.addRelease(TOOLS, { tag: `v${number}`, notes: "Faster." });
    }
    github.contents.addRelease(TOOLS, { tag: "v52", isDraft: true });

    const first = await reads.releases(remote, 1);
    expect(first.items).toHaveLength(49);
    expect(first.items[0]).toEqual({
      tag: "v51",
      name: "v51",
      notes: "Faster.",
      isPreRelease: false,
      publishedAt: "2026-01-05T09:00:00Z",
      author: "octocat",
      address: `${github.urls.web}/${TOOLS}/releases/tag/v51`,
    });
    expect(first.nextPage).toBe(2);
    expect(await reads.releases(remote, 2)).toMatchObject({
      items: [{ tag: "v2" }, { tag: "v1" }],
      nextPage: null,
    });
  });

  it("lists tags, commits without email addresses, pull requests and CI runs", async () => {
    github.workflows.addRef(TOOLS, { tag: "v1", commit: "abc" });
    expect((await reads.tags(remote, 1)).items).toEqual([{ name: "v1", commit: "abc" }]);

    expect(await reads.commits(remote, {}, 1)).toEqual({ items: [], nextPage: null });
    github.contents.addCommit(TOOLS, { id: "abc", message: "Start" });
    const commits = await reads.commits(remote, { ref: "main", path: "docs" }, 1);
    expect(commits.items).toMatchObject([{ id: "abc", message: "Start", author: "Ann Lee" }]);
    expect(JSON.stringify(commits)).not.toContain("ann@example.com");
    expect(github.requests.at(-1)?.search).toContain("sha=main&path=docs");

    expect(await reads.pullRequests(remote, "all", 1)).toEqual({ items: [], nextPage: null });
    expect(await reads.ciRuns(remote, undefined, 1)).toEqual({ items: [], nextPage: null });
  });

  it("lists issues without the pull requests GitHub lists among them", async () => {
    github.issues.addIssue(TOOLS, { number: 1, title: "It freezes", labels: ["bug"] });
    github.issues.addIssue(TOOLS, { number: 2, pullRequest: true });
    expect((await reads.issues(remote, "open", 1)).items).toMatchObject([
      { number: 1, title: "It freezes", labels: ["bug"], author: "octocat", closedAt: null },
    ]);
  });

  it("reads folders and files, never the address that carries a token", async () => {
    github.contents.addFile(TOOLS, "package.json", "{}");
    github.contents.addFile(TOOLS, "docs/über uns.md", "Grüße");

    const root = await reads.entries(remote, "");
    expect(root).toEqual([
      { name: "package.json", path: "package.json", kind: "file", size: 2 },
      { name: "docs", path: "docs", kind: "folder", size: 0 },
    ]);
    const file = await reads.file(remote, "docs/über uns.md");
    expect(new TextDecoder().decode(file?.bytes)).toBe("Grüße");
    expect(JSON.stringify([root, file])).not.toContain(FAKE_DOWNLOAD_TOKEN);

    expect(await reads.file(remote, "docs")).toBeNull();
    expect(await reads.file(remote, "gone.md")).toBeNull();
    expect(await reads.entries(remote, "package.json")).toBeNull();
  });
});

describe("what isn't read", () => {
  it("is a file over 1 MB", async () => {
    github.contents.addFile(TOOLS, "big.bin", new Uint8Array(1024 * 1024 + 1));
    await expect(reads.file(remote, "big.bin")).rejects.toMatchObject({ why: "too-large" });
  });

  it.each(["../../../user", "docs/../x", "./x", "/etc", "docs/", ""])(
    "is the path %j, which could reach another address of GitHub's API",
    async (path) => {
      await expect(reads.file(remote, path)).rejects.toMatchObject({ why: "bad-path" });
      expect(github.requests).toEqual([]);
    },
  );

  it("is a remote elsewhere, whose sign-in isn't quoted", async () => {
    const elsewhere = reads.tags("https://ann:hunter2@example.com/a/b.git", 1);
    await expect(elsewhere).rejects.toMatchObject({
      why: "not-on-github",
      message: "This Project's repository isn't on GitHub.",
    });
  });

  it("is anything while signed out", async () => {
    signIns.signIn = undefined;
    await expect(reads.tags(remote, 1)).rejects.toMatchObject({ why: "not-signed-in" });
  });

  it("is anything while the sign-in, which is kept, can't be renewed", async () => {
    const access = {
      userToken: () => Promise.reject(new GitHubAccessFailed("fetch failed")),
    } as unknown as GitHubAccess;
    const api = new GitHubRepositoryRestApi(
      github.urls,
      new GitHubRequests(externalCallsForTests()),
    );
    const unrenewed = new GitHubRepositoryReads(api, access, github.urls);
    await expect(unrenewed.tags(remote, 1)).rejects.toMatchObject({
      why: "no-answer",
      message: "The Office's sign-in to GitHub couldn't be renewed just now. Try again later.",
    });
  });

  it("is what a secondary limit refuses, told by GitHub's message alone", async () => {
    const message = "You have exceeded a secondary rate limit.";
    github.readRefusal = { status: 403, body: { message } };
    await expect(reads.tags(remote, 1)).rejects.toMatchObject({ why: "request-limit" });
  });

  it("is a repository the sign-in doesn't see, told apart from a missing file", async () => {
    const hidden = `${github.urls.web}/office/hidden`;
    await expect(reads.file(hidden, "a.md")).rejects.toMatchObject({
      why: "not-permitted",
      message: expect.stringContaining("can't read office/hidden") as string,
    });
  });

  it.each([
    [401, {}, "not-signed-in"],
    [403, {}, "not-permitted"],
    [403, { "retry-after": "60" }, "request-limit"],
    [429, {}, "request-limit"],
    [410, {}, "not-there"],
    [500, {}, "no-answer"],
  ])("is what GitHub refuses with %i %j: %s", async (status, headers, why) => {
    github.readRefusal = { status, body: { message: "secret words" }, headers };
    const refused = reads.issues(remote, "open", 1);
    await expect(refused).rejects.toMatchObject({ why });
    await expect(refused).rejects.not.toThrow("secret words");
  });

  it("is anything once under a fifth of the hour's requests is left, asking GitHub no more", async () => {
    github.requestsLeft = { limit: 5000, remaining: 1000 };
    await reads.tags(remote, 1);
    github.requestsLeft = { limit: 5000, remaining: 999 };
    await reads.tags(remote, 1);

    const asked = github.requests.length;
    await expect(reads.tags(remote, 1)).rejects.toMatchObject({ why: "request-limit" });
    expect(github.requests).toHaveLength(asked);
  });
});
