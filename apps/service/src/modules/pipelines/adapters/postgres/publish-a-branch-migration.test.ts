import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { INestApplication } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { rolledBackMigration } from "../../../../../test/test-database.js";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { builtInPipelines, PUBLISH_A_BRANCH_PIPELINE } from "../../domain/built-in-pipelines.js";
import { reviewTheDiffStageTemplate } from "../../domain/built-in-stage-templates.js";

let app: INestApplication;
let database: Database;

beforeAll(async () => {
  ({ app } = await startTestApplication({ database: true }));
  database = app.get(DATABASE);
});

afterAll(async () => {
  await app.close();
});

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

const builtIn = builtInPipelines.find(({ id }) => id === PUBLISH_A_BRANCH_PIPELINE);

/** The migration's seeds: its INSERT statements, the columns' ALTERs left out. */
async function seeds(): Promise<string[]> {
  const migration = await readFile(
    new URL("../../../../../drizzle/0237_publish_a_branch.sql", import.meta.url),
    "utf8",
  );
  return migration
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter((statement) => statement.includes("INSERT INTO"));
}

async function runSeeds(transaction: Transaction): Promise<number[]> {
  const counts: number[] = [];
  for (const insert of await seeds()) {
    counts.push((await transaction.execute(sql.raw(insert))).rowCount ?? 0);
  }
  return counts;
}

async function removeBuiltIns(transaction: Transaction): Promise<void> {
  await transaction.execute(sql`DELETE FROM "pipelines" WHERE "id" = ${PUBLISH_A_BRANCH_PIPELINE}`);
  await transaction.execute(
    sql`DELETE FROM "stage_templates" WHERE "id" = ${reviewTheDiffStageTemplate.id}`,
  );
}

describe("migration 0237, Publish a branch", () => {
  it("seeds the Pipeline and the Review the diff template as the domain has them", async () => {
    const seeded = await rolledBackMigration(database, async (transaction) => {
      await removeBuiltIns(transaction);
      const counts = await runSeeds(transaction);
      const pipeline = await transaction.execute<{
        name: string;
        description: string;
        stages: unknown;
      }>(
        sql`SELECT "name", "description", "stages" FROM "pipelines" WHERE "id" = ${PUBLISH_A_BRANCH_PIPELINE}`,
      );
      const template = await transaction.execute<{ stage: unknown }>(
        sql`SELECT "stage" FROM "stage_templates" WHERE "id" = ${reviewTheDiffStageTemplate.id}`,
      );
      return { counts, pipeline: pipeline.rows[0], template: template.rows[0] };
    });

    expect(seeded.counts).toEqual([1, 1]);
    expect(seeded.pipeline).toEqual({
      name: builtIn?.name,
      description: builtIn?.description,
      stages: builtIn?.stages,
    });
    expect(seeded.template?.stage).toEqual(reviewTheDiffStageTemplate.stage);
  });

  it("seeds nothing when the user has a Pipeline and a template of those names", async () => {
    const counts = await rolledBackMigration(database, async (transaction) => {
      await removeBuiltIns(transaction);
      await transaction.execute(
        sql`INSERT INTO "pipelines" ("id", "name", "description", "stages") VALUES (${randomUUID()}, 'Publish a branch', 'The user''s own.', '[]'::jsonb)`,
      );
      await transaction.execute(
        sql`INSERT INTO "stage_templates" ("id", "stage") VALUES (${randomUUID()}, '{"kind":"gate","key":"look","name":"Review the diff","optional":false}'::jsonb)`,
      );
      return runSeeds(transaction);
    });

    expect(counts).toEqual([0, 0]);
  });

  it("adds a nullable Pipeline column and a defaulted, non-null unticked-Stages column", async () => {
    const { rows } = await database.execute<{
      column_name: string;
      is_nullable: string;
      column_default: string | null;
    }>(
      sql`SELECT column_name, is_nullable, column_default FROM information_schema.columns
          WHERE table_name = 'projects' AND column_name IN ('pipeline_for_publishing_a_branch', 'stages_unticked_by_default')
          ORDER BY column_name`,
    );

    expect(rows).toEqual([
      { column_name: "pipeline_for_publishing_a_branch", is_nullable: "YES", column_default: null },
      {
        column_name: "stages_unticked_by_default",
        is_nullable: "NO",
        column_default: "'{}'::text[]",
      },
    ]);
  });
});
