import { boolean, jsonb, pgTable, text } from "drizzle-orm/pg-core";

/** A Shared cache's contents as its row holds them, the time as ISO text. */
export interface SharedCacheContentsColumn {
  readonly filledAt: string;
  readonly commit: string;
  readonly sizeBytes: number;
  readonly generation: string;
  readonly volumes: readonly string[];
}

export interface SharedCacheFailureColumn {
  readonly failedAt: string;
  readonly because: string;
  readonly output: string;
}

/** Each Project's Shared cache (spec §5.5, "The Shared cache"), once one was filled or asked for. */
export const sharedCaches = pgTable("shared_caches", {
  projectId: text("project_id").primaryKey(),
  /** Null while it holds nothing. */
  contents: jsonb("contents").$type<SharedCacheContentsColumn>(),
  attemptedDigest: text("attempted_digest"),
  fillAsked: boolean("fill_asked").notNull().default(false),
  lastFailure: jsonb("last_failure").$type<SharedCacheFailureColumn>(),
});
