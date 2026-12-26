import { shelfToolRepositoryAnswerSchemas } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  RepositoryNotRead,
  type GitHubRepositoryReads,
  type RepositoryNotReadWhy,
} from "../../../github/index.js";
import { isRepositoryRead, type RepositoryRead } from "../../domain/repository-read.js";
import { checkedCall, onTheWire } from "../wire/tool-call-wire.js";
import { GitHubOfficeRepositories } from "./github-office-repositories.js";

const URL_OF_REMOTE = "https://github.com/acme/radar.git";
const AT = "2026-01-05T09:00:00Z";
const address = "https://github.com/acme/radar/x";
const asked: unknown[][] = [];

/** Answers each list with one item whole and a second page to come. */
function listing(item: object) {
  return (...given: unknown[]) => {
    asked.push(given);
    return Promise.resolve({ items: [item], nextPage: 2 });
  };
}

const written = { title: "It freezes", body: "Often.", author: "ann", labels: ["bug"], address };
const reads = {
  releases: listing({
    tag: "v1",
    name: "One",
    notes: "Faster.",
    isPreRelease: false,
    publishedAt: AT,
    author: "ann",
    address,
  }),
  tags: listing({ name: "v1", commit: "c0ffee" }),
  commits: listing({ id: "c0ffee", message: "Start", author: "Ann Lee", at: AT, address }),
  pullRequests: listing({
    ...written,
    number: 3,
    state: "merged",
    isDraft: false,
    from: "fix",
    into: "main",
    openedAt: AT,
    closedAt: AT,
    mergedAt: AT,
  }),
  issues: listing({ ...written, number: 4, state: "open", openedAt: AT, closedAt: null }),
  ciRuns: listing({
    id: 9,
    name: "Verify",
    title: "Start",
    number: 1,
    event: "push",
    branch: "main",
    commit: "c0ffee",
    state: "succeeded",
    startedAt: AT,
    updatedAt: AT,
    address,
  }),
  entries: (...given: unknown[]) => {
    asked.push(given);
    return Promise.resolve([{ name: "docs", path: "docs", kind: "folder", size: 0 }]);
  },
  file: (...given: unknown[]) => {
    asked.push(given);
    return Promise.resolve({ bytes: Buffer.from("# Radar"), size: 7 });
  },
} as unknown as GitHubRepositoryReads;

function repositoryRead(call: object): RepositoryRead {
  const checked = checkedCall({ project: "p1", ...call });
  if (!isRepositoryRead(checked)) throw new Error("It is no read of a repository.");
  return checked;
}

describe("a tool's read of a repository", () => {
  it.each([
    [{ call: "repository.releases" }, [1]],
    [{ call: "repository.tags", after: "2" }, [2]],
    [{ call: "repository.commits", ref: "main", path: "docs" }, [{ ref: "main", path: "docs" }, 1]],
    [{ call: "repository.pull-requests" }, ["open", 1]],
    [{ call: "repository.issues", state: "all", after: "7" }, ["all", 7]],
    [{ call: "repository.ci-runs", branch: "main" }, ["main", 1]],
    [{ call: "repository.files" }, ["", undefined]],
    [{ call: "repository.file", path: "README.md", ref: "v1" }, ["README.md", "v1"]],
  ] as const)("$call asks GitHub, and answers the contract's fields alone", async (call, given) => {
    const read = repositoryRead(call);
    const content = await new GitHubOfficeRepositories(reads).read(URL_OF_REMOTE, read);
    expect(asked.at(-1)).toEqual([URL_OF_REMOTE, ...given]);

    const answer = onTheWire(read, { repository: "acme/radar", content });
    // Parsing leaves out a field the contract doesn't have.
    expect(shelfToolRepositoryAnswerSchemas[call.call].parse(answer)).toEqual(answer);
  });

  it("tells the next page as text to ask it by, and none by null", () => {
    const read = repositoryRead({ call: "repository.tags" });
    const next = (nextPage: number | null) =>
      onTheWire(read, { repository: "acme/radar", content: { tags: [], nextPage } });
    expect(next(2)).toEqual({ tags: [], next: "2" });
    expect(next(null)).toEqual({ tags: [], next: null });
  });

  it("tells a file that isn't there by null", () => {
    const none = { repository: "acme/radar", content: { file: null } };
    expect(onTheWire(repositoryRead({ call: "repository.file", path: "a" }), none)).toEqual({
      file: null,
    });
  });

  it.each(["0", "-1", "1.5", "two", "10000000"])("refuses the page %j", (after) => {
    expect(() => repositoryRead({ call: "repository.tags", after })).toThrow(
      expect.objectContaining({ code: "wrong-call" }),
    );
  });

  it.each([
    ["not-on-github", "not-available"],
    ["not-signed-in", "not-available"],
    ["not-permitted", "not-available"],
    ["not-there", "not-available"],
    ["request-limit", "limit"],
    ["too-large", "limit"],
    ["bad-path", "wrong-call"],
    ["no-answer", "no-answer"],
  ] as const)("%s is refused with %s, in the same words", async (why, code) => {
    const refusing = {
      tags: () => Promise.reject(new RepositoryNotRead(why satisfies RepositoryNotReadWhy, "Why.")),
    } as unknown as GitHubRepositoryReads;
    await expect(
      new GitHubOfficeRepositories(refusing).read(
        URL_OF_REMOTE,
        repositoryRead({ call: "repository.tags" }),
      ),
    ).rejects.toMatchObject({ code, message: "Why." });
  });
});
