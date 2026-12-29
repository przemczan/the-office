import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import type { SharedCache } from "../../domain/shared-cache.js";
import { PostgresSharedCacheRepository } from "./postgres-shared-cache-repository.js";

let app: INestApplication;
let sharedCaches: PostgresSharedCacheRepository;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresSharedCacheRepository],
  }));
  sharedCaches = app.get(PostgresSharedCacheRepository);
});

afterAll(async () => {
  await app.close();
});

describe("PostgresSharedCacheRepository", () => {
  it("saves a Project's Shared cache whole, over the one it has, and removes it", async () => {
    const filled: SharedCache = {
      projectId: `shop-${randomUUID()}`,
      contents: {
        filledAt: new Date("2026-12-29T10:00:00.000Z"),
        commit: "a".repeat(40),
        sizeBytes: 5_000_000_000,
        generation: "g1",
        volumes: ["gradle-home"],
      },
      attemptedDigest: "digest",
      fillAsked: true,
      lastFailure: {
        failedAt: new Date("2026-12-28T10:00:00.000Z"),
        because: "Build ended with the exit code 1.",
        output: "BUILD FAILED",
      },
    };
    await sharedCaches.save(filled);
    expect(await sharedCaches.find(filled.projectId)).toEqual(filled);
    expect(await sharedCaches.list()).toContainEqual(filled);

    const cleared: SharedCache = {
      projectId: filled.projectId,
      contents: undefined,
      attemptedDigest: undefined,
      fillAsked: false,
      lastFailure: undefined,
    };
    await sharedCaches.save(cleared);
    expect(await sharedCaches.find(filled.projectId)).toEqual(cleared);

    await sharedCaches.remove(filled.projectId);
    expect(await sharedCaches.find(filled.projectId)).toBeUndefined();
  });
});
