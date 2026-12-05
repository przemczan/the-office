import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import type { WorkstationCommandRunRecord } from "../../domain/workstation-command-run.js";
import { PostgresWorkstationCommandRunRepository } from "./postgres-workstation-command-run-repository.js";

let app: INestApplication;
let repository: PostgresWorkstationCommandRunRepository;
/** This file's own Project: every test file shares the database. */
const projectId = `project-${randomUUID()}`;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresWorkstationCommandRunRepository],
  }));
  repository = app.get(PostgresWorkstationCommandRunRepository);
});

afterAll(async () => {
  await app.close();
});

function aRun(minute: number, fields: Partial<WorkstationCommandRunRecord> = {}) {
  return {
    id: randomUUID(),
    projectId,
    commandLine: `echo ${minute}`,
    why: "uv is missing",
    askedBy: { roleKey: "developer", name: "Dev" },
    approvedBy: undefined,
    threadId: `thread-${minute}`,
    taskId: undefined,
    startedAt: new Date(Date.UTC(2026, 10, 1, 10, minute)),
    durationMs: 12,
    outcome: "passed",
    exitCode: 0,
    output: `${minute}\n`,
    ...fields,
  } satisfies WorkstationCommandRunRecord;
}

describe("PostgresWorkstationCommandRunRepository", () => {
  it("keeps every field, lists the newest first up to the limit, and only the Project's", async () => {
    const task = randomUUID();
    const full = aRun(3, {
      approvedBy: "Ann",
      taskId: task,
      outcome: "failed",
      exitCode: 2,
    });
    await repository.save(aRun(1));
    await repository.save(full);
    await repository.save(aRun(2, { exitCode: undefined, outcome: "timed-out" }));
    await repository.save(aRun(9, { projectId: `other-${randomUUID()}` }));

    expect(await repository.newest(projectId, 20)).toEqual([
      full,
      expect.objectContaining({ threadId: "thread-2", exitCode: undefined, approvedBy: undefined }),
      expect.objectContaining({ threadId: "thread-1" }),
    ]);
    const limited = await repository.newest(projectId, 2);
    expect(limited.map((run) => run.threadId)).toEqual(["thread-3", "thread-2"]);
    expect(limited[0]?.taskId).toBe(task);
  });
});
