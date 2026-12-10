import { describe, expect, it } from "vitest";
import { aDecision } from "../domain/decision.fixtures.js";
import { aThread } from "../domain/thread.fixtures.js";
import type { Thread } from "../domain/thread.js";
import type { ThreadRepository } from "../ports/thread-repository.js";
import type { ThreadRunner } from "./thread-runner.js";
import { ThreadsAtWork } from "./threads-at-work.js";

function serviceAnswering(threads: readonly Thread[]): ThreadsAtWork {
  const repository = { answering: () => Promise.resolve(threads) } as unknown as ThreadRepository;
  return new ThreadsAtWork(repository, {} as ThreadRunner);
}

describe("ThreadsAtWork.sessionsWorking", () => {
  it("counts the sessions working now, in Stages, chats and Threads, but not one waiting on its Decision", async () => {
    const service = serviceAnswering([
      aThread({ id: crypto.randomUUID(), state: "answering", stageThread: true }),
      aThread({ id: crypto.randomUUID(), state: "answering" }),
      aThread({
        id: crypto.randomUUID(),
        state: "answering",
        stageThread: true,
        openDecisions: [aDecision()],
      }),
    ]);

    expect(await service.sessionsWorking()).toBe(2);
  });
});

function serviceOnTask(threads: readonly Thread[], running: ReadonlySet<string>): ThreadsAtWork {
  const repository = {
    listIn: (home: { kind: string; taskId?: string }) =>
      Promise.resolve(home.kind === "task" && home.taskId === "task-1" ? threads : []),
  } as unknown as ThreadRepository;
  const runner = { isTurnRunning: (id: string) => running.has(id) } as unknown as ThreadRunner;
  return new ThreadsAtWork(repository, runner);
}

describe("ThreadsAtWork.isTurnRunningOnTask", () => {
  it("is true while any Thread on the Task has a turn running, its Stage Threads among them", async () => {
    const idle = aThread({ id: crypto.randomUUID() });
    const stage = aThread({ id: crypto.randomUUID(), stageThread: true });

    const service = serviceOnTask([idle, stage], new Set([stage.id]));

    expect(await service.isTurnRunningOnTask("task-1")).toBe(true);
  });

  it("is false while every Thread on the Task waits, and for a Task with no Thread", async () => {
    const idle = aThread({ id: crypto.randomUUID() });

    const service = serviceOnTask([idle], new Set());

    expect(await service.isTurnRunningOnTask("task-1")).toBe(false);
    expect(await service.isTurnRunningOnTask("task-2")).toBe(false);
  });
});

describe("ThreadsAtWork.turnStartedAt", () => {
  it("is when the Thread's running turn began, and nothing while it waits or is unknown", async () => {
    const since = new Date("2026-12-10T08:00:00.000Z");
    const answering = aThread({
      id: crypto.randomUUID(),
      state: "answering",
      answeringSince: since,
    });
    const waiting = aThread({ id: crypto.randomUUID(), state: "waiting", answeringSince: since });
    const threads = new Map([answering, waiting].map((thread) => [thread.id, thread]));
    const repository = {
      find: (id: string) => Promise.resolve(threads.get(id)),
    } as unknown as ThreadRepository;
    const service = new ThreadsAtWork(repository, {} as ThreadRunner);

    expect(await service.turnStartedAt(answering.id)).toEqual(since);
    expect(await service.turnStartedAt(waiting.id)).toBeUndefined();
    expect(await service.turnStartedAt(crypto.randomUUID())).toBeUndefined();
  });
});
