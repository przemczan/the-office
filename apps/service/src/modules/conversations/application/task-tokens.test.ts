import { describe, expect, it } from "vitest";
import { NO_TOKENS, type Thread } from "../domain/thread.js";
import { aThread } from "../domain/thread.fixtures.js";
import type { ThreadRepository } from "../ports/thread-repository.js";
import { TaskTokens } from "./task-tokens.js";

const home = { kind: "task", taskId: "3b1f6f0e-2a4d-4c8e-9f1a-7d2e5c6b8a90" } as const;

function used(input: number, fields: Partial<Thread>): Thread {
  return aThread({ id: crypto.randomUUID(), home, tokens: { ...NO_TOKENS, input }, ...fields });
}

function tokensOf(threads: readonly Thread[]): TaskTokens {
  const repository = { listIn: () => Promise.resolve(threads) };
  return new TaskTokens(repository as unknown as ThreadRepository);
}

const asked = (decisionId: string, askerThreadId: string) => ({
  consultation: { decisionId, askerThreadId, askerRoleKey: undefined },
});

describe("a Task's Consultations, for its Stages' budgets", () => {
  it("lists them with who asked, a chained one as the outermost, and no other Thread", async () => {
    const startedAt = new Date("2026-12-01T10:00:00Z");
    const tokens = tokensOf([
      used(100, { stageThread: true }),
      used(3, {}),
      used(20, { id: "outer", startedAt, ...asked("first", "stage-thread") }),
      used(7, { id: "inner", ...asked("second", "outer") }),
      used(5, { ...asked("third", "inner") }),
    ]);

    const outermost = { decisionId: "first", startedAt, askingThreadId: "stage-thread" };
    await expect(tokens.consultationsOn(home.taskId)).resolves.toEqual([
      { tokens: 20, ...outermost },
      { tokens: 7, ...outermost },
      { tokens: 5, ...outermost },
    ]);
  });

  it("leaves cache reads out", async () => {
    const counts = { input: 1, output: 2, cacheCreation: 4, cacheRead: 1_000 };
    const tokens = tokensOf([used(0, { tokens: counts, ...asked("first", "stage-thread") })]);

    await expect(tokens.consultationsOn(home.taskId)).resolves.toMatchObject([{ tokens: 7 }]);
  });
});
