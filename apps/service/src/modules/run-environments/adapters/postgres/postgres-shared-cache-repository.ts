import { Inject, Injectable } from "@nestjs/common";
import { asc, eq } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { SharedCache } from "../../domain/shared-cache.js";
import { SharedCacheRepository } from "../../ports/shared-cache-repository.js";
import { sharedCaches } from "./shared-caches.schema.js";

@Injectable()
export class PostgresSharedCacheRepository extends SharedCacheRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async find(projectId: string): Promise<SharedCache | undefined> {
    const [row] = await this.database
      .select()
      .from(sharedCaches)
      .where(eq(sharedCaches.projectId, projectId));
    return row && toSharedCache(row);
  }

  async list(): Promise<readonly SharedCache[]> {
    const rows = await this.database
      .select()
      .from(sharedCaches)
      .orderBy(asc(sharedCaches.projectId));
    return rows.map(toSharedCache);
  }

  async save({
    projectId,
    contents,
    attemptedDigest,
    fillAsked,
    lastFailure,
  }: SharedCache): Promise<void> {
    const values = {
      contents:
        contents === undefined ? null : { ...contents, filledAt: contents.filledAt.toISOString() },
      attemptedDigest: attemptedDigest ?? null,
      fillAsked,
      lastFailure:
        lastFailure === undefined
          ? null
          : { ...lastFailure, failedAt: lastFailure.failedAt.toISOString() },
    };
    await this.database
      .insert(sharedCaches)
      .values({ projectId, ...values })
      .onConflictDoUpdate({ target: sharedCaches.projectId, set: values });
  }

  async remove(projectId: string): Promise<void> {
    await this.database.delete(sharedCaches).where(eq(sharedCaches.projectId, projectId));
  }
}

function toSharedCache(row: typeof sharedCaches.$inferSelect): SharedCache {
  const { projectId, contents, attemptedDigest, fillAsked, lastFailure } = row;
  return {
    projectId,
    contents: contents ? { ...contents, filledAt: new Date(contents.filledAt) } : undefined,
    attemptedDigest: attemptedDigest ?? undefined,
    fillAsked,
    lastFailure: lastFailure
      ? { ...lastFailure, failedAt: new Date(lastFailure.failedAt) }
      : undefined,
  };
}
