import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { TurnEnded } from "../../domain/conversation-events.js";
import type { Thread } from "../../domain/thread.js";
import { aThread } from "../../domain/thread.fixtures.js";
import { ANN_LEE, BEN_ITO } from "../../domain/user.fixtures.js";
import { PostgresChangesAllowedRepository } from "./postgres-changes-allowed-repository.js";
import { PostgresThreadRepository } from "./postgres-thread-repository.js";

let app: INestApplication;
let threads: PostgresThreadRepository;
let repository: PostgresChangesAllowedRepository;

const AT = new Date("2026-12-14T10:00:00.000Z");

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresThreadRepository, PostgresChangesAllowedRepository],
  }));
  threads = app.get(PostgresThreadRepository);
  repository = app.get(PostgresChangesAllowedRepository);
});

afterAll(async () => {
  await app.close();
});

/** A Caretaker chat Thread of this test's own, `state` as given. */
async function aThreadThat(state: Thread["state"]): Promise<Thread> {
  const thread = aThread({
    id: randomUUID(),
    home: { kind: "chat", roleKey: "caretaker" },
    roleKey: "caretaker",
    state,
  });
  await threads.add(thread);
  return thread;
}

async function nowIs(thread: Thread, state: Thread["state"]): Promise<void> {
  await threads.update(thread.id, (latest) => {
    const changed: Thread = { ...latest, state };
    return { thread: changed, logged: [], event: new TurnEnded(changed, AT) };
  });
}

describe("PostgresChangesAllowedRepository", () => {
  it("allows changes at once in a Thread that isn't answering", async () => {
    const thread = await aThreadThat("waiting");

    await expect(repository.allowOrQueue(thread.id, ANN_LEE, AT)).resolves.toBe("allowed");

    await expect(repository.isAllowed(thread.id)).resolves.toBe(true);
    await expect(repository.queuedAmong([thread.id])).resolves.toEqual(new Map());
    // Already allowed: nothing more.
    await expect(repository.allowOrQueue(thread.id, BEN_ITO, AT)).resolves.toBe("allowed");
  });

  it("queues the switch-on while the Thread answers, keeping who asked first, and applies it once it doesn't", async () => {
    const thread = await aThreadThat("answering");

    await expect(repository.allowOrQueue(thread.id, ANN_LEE, AT)).resolves.toBe("queued");
    await expect(repository.allowOrQueue(thread.id, BEN_ITO, AT)).resolves.toBe("queued");

    // Never seen allowed while queued, as the release before reads it.
    await expect(repository.isAllowed(thread.id)).resolves.toBe(false);
    await expect(repository.allowedAmong([thread.id])).resolves.toEqual(new Set());
    await expect(repository.queuedAmong([thread.id])).resolves.toEqual(
      new Map([[thread.id, ANN_LEE]]),
    );
    // Still answering: nothing applies.
    await expect(repository.applyQueued(thread.id, AT)).resolves.toBeUndefined();

    await nowIs(thread, "waiting");
    await expect(repository.applyQueued(thread.id, AT)).resolves.toEqual(ANN_LEE);
    await expect(repository.applyQueued(thread.id, AT)).resolves.toBeUndefined();
    await expect(repository.isAllowed(thread.id)).resolves.toBe(true);
    await expect(repository.queuedAmong([thread.id])).resolves.toEqual(new Map());
  });

  it("cancels a queued switch-on on Switch off, and switches allowed changes off", async () => {
    const queued = await aThreadThat("answering");
    const allowed = await aThreadThat("waiting");
    const neither = await aThreadThat("waiting");
    await repository.allowOrQueue(queued.id, ANN_LEE, AT);
    await repository.allowOrQueue(allowed.id, ANN_LEE, AT);

    await expect(repository.switchOff(queued.id)).resolves.toBe("cancelled");
    await expect(repository.switchOff(allowed.id)).resolves.toBe("switched-off");
    await expect(repository.switchOff(neither.id)).resolves.toBe("none");

    await nowIs(queued, "waiting");
    await expect(repository.applyQueued(queued.id, AT)).resolves.toBeUndefined();
    await expect(repository.allowedAmong([queued.id, allowed.id])).resolves.toEqual(new Set());
  });
});
