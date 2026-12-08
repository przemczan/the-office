import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import type { GitStateOperationStart } from "../../domain/git-state-operation.js";
import { PostgresGitStateOperationRepository } from "./postgres-git-state-operation-repository.js";

let app: INestApplication;
let repository: PostgresGitStateOperationRepository;
/** This file's own Project: every test file shares the database. */
const projectId = `project-${randomUUID()}`;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresGitStateOperationRepository],
  }));
  repository = app.get(PostgresGitStateOperationRepository);
});

afterAll(async () => {
  await app.close();
});

function aStart(minute: number, fields: Partial<GitStateOperationStart> = {}) {
  return {
    id: randomUUID(),
    projectId,
    taskId: null,
    operation: "detach-office-clone",
    folder: "/office/repositories/host/owner/shop",
    branch: "main",
    why: "main is needed for the merge",
    author: {
      madeBy: { kind: "person", roleKey: "caretaker", threadId: "thread-1" },
      askedBy: "user-1",
      allowedBy: "user-1",
    },
    before: { head: "a".repeat(40), branch: "main" },
    startedAt: new Date(Date.UTC(2026, 11, 8, 10, minute)),
    ...fields,
  } satisfies GitStateOperationStart;
}

describe("PostgresGitStateOperationRepository", () => {
  it("starts a row, ends it once, and keeps every field", async () => {
    const start = aStart(1);
    await repository.start(start);
    const endedAt = new Date(Date.UTC(2026, 11, 8, 10, 2));

    const ended = await repository.end(
      start.id,
      { outcome: "done", after: { head: "a".repeat(40), branch: null } },
      endedAt,
    );
    const again = await repository.end(start.id, { outcome: "failed", detail: "late" }, endedAt);

    expect(again).toBeUndefined();
    expect(ended).toEqual({
      id: start.id,
      projectId,
      taskId: null,
      operation: "detach-office-clone",
      folder: start.folder,
      branch: "main",
      why: start.why,
      madeBy: { kind: "person", roleKey: "caretaker", threadId: "thread-1" },
      askedBy: "user-1",
      allowedBy: "user-1",
      before: start.before,
      after: { head: "a".repeat(40), branch: null },
      outcome: "done",
      detail: null,
      startedAt: start.startedAt,
      endedAt,
    });
    expect(await repository.newest(projectId, 20)).toEqual([ended]);
    expect(await repository.find(start.id)).toEqual(ended);
    expect(await repository.find(crypto.randomUUID())).toBeUndefined();
  });

  it("lists a Task's rows oldest first, the Project's newest first up to the limit", async () => {
    const taskId = randomUUID();
    const later = aStart(20, { taskId, operation: "release-worktree" });
    const earlier = aStart(10, {
      taskId,
      operation: "discard-task-changes",
      before: { head: "b".repeat(40), branch: `office/${taskId}`, paths: ["a.txt"] },
    });
    await repository.start(later);
    await repository.start(earlier);
    await repository.end(earlier.id, { outcome: "failed", detail: "git said no" }, new Date());

    expect((await repository.ofTask(taskId)).map(({ id }) => id)).toEqual([earlier.id, later.id]);
    expect((await repository.ofTask(taskId))[0]).toMatchObject({
      outcome: "failed",
      detail: "git said no",
      after: null,
      before: { paths: ["a.txt"] },
    });
    expect((await repository.newest(projectId, 2)).map(({ id }) => id)).toEqual([
      later.id,
      earlier.id,
    ]);
  });

  it("marks the rows still started as interrupted, and only those", async () => {
    const started = aStart(30);
    await repository.start(started);
    const endedAt = new Date(Date.UTC(2026, 11, 8, 11, 0));

    const marked = await repository.markStartedInterrupted(endedAt);

    expect(marked.map(({ id }) => id)).toContain(started.id);
    expect(marked.every(({ outcome }) => outcome === "interrupted")).toBe(true);
    const [newest] = await repository.newest(projectId, 1);
    expect(newest).toMatchObject({ id: started.id, outcome: "interrupted", endedAt });
    expect(await repository.markStartedInterrupted(endedAt)).not.toContainEqual(
      expect.objectContaining({ id: started.id }),
    );
  });
});
