import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import { startTestApplication } from "../../../../../test/test-application.js";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { Notification, Pointer } from "../../domain/notification.js";
import { notifications } from "./notifications.schema.js";
import { PostgresNotificationRepository } from "./postgres-notification-repository.js";

let app: INestApplication;
let repository: PostgresNotificationRepository;
let database: Database;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresNotificationRepository],
  }));
  repository = app.get(PostgresNotificationRepository);
  database = app.get<Database>(DATABASE);
});

afterAll(async () => {
  await app.close();
});

// A year no other file's clock reaches, so delivery elsewhere never acts on these (testing.md).
const RAISED_AT = new Date("2997-03-01T09:00:00Z");

function notification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: randomUUID(),
    kind: "outcomes.task-done",
    roleKey: undefined,
    line: "I finished the Task.",
    shortLine: undefined,
    at: undefined,
    pointsTo: { kind: "task", taskId: randomUUID() },
    raisedAt: RAISED_AT,
    gathers: [],
    forUser: undefined,
    ...overrides,
  };
}

describe("PostgresNotificationRepository, rows of a newer release", () => {
  it("leaves out an unknown kind or pointer from open and received Notifications, keeping the rows", async () => {
    const known = notification();
    const unknownKind = notification({
      kind: "office.later-release.kind" as Notification["kind"],
      pointsTo: { kind: "office" },
    });
    const unknownPointer = notification({
      pointsTo: { kind: "file", path: "/projects/a.txt" } as unknown as Pointer,
    });
    const ids = [known.id, unknownKind.id, unknownPointer.id];
    for (const each of [known, unknownKind, unknownPointer]) await repository.add(each);
    const userId = randomUUID();

    try {
      const openIds = (await repository.listOpen()).map(({ id }) => id);
      const receivedIds = (await repository.listReceived(userId)).map(({ id }) => id);

      expect(openIds.filter((id) => ids.includes(id))).toEqual([known.id]);
      expect(receivedIds.filter((id) => ids.includes(id))).toEqual([known.id]);
      const stored = await database
        .select({ kind: notifications.kind, clearedAt: notifications.clearedAt })
        .from(notifications)
        .where(inArray(notifications.id, [unknownKind.id, unknownPointer.id]));
      expect(stored).toHaveLength(2);
      expect(stored.every(({ clearedAt }) => clearedAt === null)).toBe(true);
    } finally {
      await repository.clear(ids, RAISED_AT);
    }
  });
});

describe("PostgresNotificationRepository, a kind's Notifications since a time", () => {
  it("has the cleared ones too, and none raised earlier", async () => {
    const pointsTo = {
      kind: "experiment",
      projectId: "p1",
      experimentId: randomUUID(),
    } as const;
    const since = new Date(RAISED_AT.getTime() + 1000);
    const earlier = notification({ kind: "outcomes.experiment", pointsTo });
    const later = notification({ kind: "outcomes.experiment", pointsTo, raisedAt: since });
    for (const each of [earlier, later]) await repository.add(each);
    await repository.clear([earlier.id, later.id], since);

    const ids = (await repository.raisedSince("outcomes.experiment", since)).map(({ id }) => id);

    expect(ids).toContain(later.id);
    expect(ids).not.toContain(earlier.id);
  });
});
