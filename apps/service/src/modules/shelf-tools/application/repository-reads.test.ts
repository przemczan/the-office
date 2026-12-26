import { beforeEach, describe, expect, it } from "vitest";
import type { Schedule } from "../../../platform/schedule/schedule.js";
import {
  REPOSITORY_ANSWER_KEPT_MS,
  REPOSITORY_READS_AN_HOUR,
  type RepositoryRead,
} from "../domain/repository-read.js";
import { ToolCallRefused } from "../domain/tool-call.js";
import {
  EVERYWHERE,
  inProjects,
  officeRecords,
  RecordedRepositories,
} from "../shelf-tools.fixtures.js";
import { RepositoryReads } from "./repository-reads.js";

const tags = (project = "shown", page = 1): RepositoryRead => ({
  call: "repository.tags",
  project,
  page,
});

let now: number;
let github: RecordedRepositories;
let reads: RepositoryReads;

beforeEach(() => {
  now = Date.parse("2026-12-01T08:00:00Z");
  github = new RecordedRepositories();
  const schedule = { now: () => new Date(now) } as Schedule;
  reads = new RepositoryReads(officeRecords().projects, github, schedule);
});

describe("reading a Project's repository", () => {
  it("answers what GitHub holds, with the repository's name", async () => {
    expect(await reads.answer("tool", tags(), inProjects("shown"))).toEqual({
      repository: "a/b",
      content: { tags: [{ name: "v1", commit: "c0ffee" }], nextPage: 2 },
    });
  });

  it("says the same of a Project not picked as of one that isn't there, and asks GitHub nothing", async () => {
    const refusal = {
      code: "not-available",
      message: "This Project isn't among those this tool may read.",
    };
    await expect(reads.answer("tool", tags("shown"), inProjects("outside"))).rejects.toMatchObject(
      refusal,
    );
    await expect(reads.answer("tool", tags("gone"), EVERYWHERE)).rejects.toMatchObject(refusal);
    expect(github.asked).toEqual([]);
  });

  it("says a Project with no repository on GitHub has none", async () => {
    await expect(reads.answer("tool", tags("outside"), EVERYWHERE)).rejects.toMatchObject({
      code: "not-available",
      message: "This Project's repository isn't on GitHub.",
    });
  });

  it("keeps an answer a minute for every tool that may read the Project, and no other", async () => {
    await reads.answer("tool", tags(), EVERYWHERE);
    await reads.answer("another", tags(), EVERYWHERE);
    await expect(reads.answer("third", tags(), inProjects("outside"))).rejects.toThrow("may read");
    await reads.answer("tool", tags("shown", 2), EVERYWHERE);
    expect(github.asked).toHaveLength(2);

    now += REPOSITORY_ANSWER_KEPT_MS;
    await reads.answer("tool", tags(), EVERYWHERE);
    expect(github.asked).toHaveLength(3);
  });

  it("keeps no refusal", async () => {
    github.failure = new ToolCallRefused("not-available", "The Office isn't signed in.");
    await expect(reads.answer("tool", tags(), EVERYWHERE)).rejects.toThrow("signed in");
    await expect(reads.answer("tool", tags(), EVERYWHERE)).resolves.toBeDefined();
  });

  it("holds each tool to its reads an hour, not counting a kept answer", async () => {
    for (let page = 1; page <= REPOSITORY_READS_AN_HOUR; page++) {
      await reads.answer("tool", tags("shown", page), EVERYWHERE);
    }
    await expect(
      reads.answer("tool", tags("shown", REPOSITORY_READS_AN_HOUR), EVERYWHERE),
    ).resolves.toBeDefined();
    await expect(reads.answer("tool", tags("shown", 999), EVERYWHERE)).rejects.toMatchObject({
      code: "limit",
    });
    await expect(reads.answer("another", tags("shown", 999), EVERYWHERE)).resolves.toBeDefined();

    now += 60 * 60_000;
    await expect(reads.answer("tool", tags(), EVERYWHERE)).resolves.toBeDefined();
  });
});
