import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { INestApplication } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { rolledBackMigration } from "../../../../../test/test-database.js";
import { DATABASE, type Database } from "../../../../platform/database/database.js";

let app: INestApplication;
let database: Database;

beforeAll(async () => {
  ({ app } = await startTestApplication({ database: true }));
  database = app.get(DATABASE);
});

afterAll(async () => {
  await app.close();
});

describe("migration 0239", () => {
  it("adds a nullable recommended merge method, leaving a pull request opened before it with none", async () => {
    const migration = await readFile(
      new URL(
        "../../../../../drizzle/0239_pull_request_recommended_merge_method.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const projectId = `project-${randomUUID()}`;

    const methods = await rolledBackMigration(database, async (transaction) => {
      await transaction.execute(
        sql`ALTER TABLE "pull_requests" DROP COLUMN "recommended_merge_method"`,
      );
      await transaction.execute(
        sql`INSERT INTO "projects" ("id", "name", "path", "base_branch", "mark_label",
            "mark_colour", "install_command", "publishing_mode", "default_pipeline",
            "use_project_skills", "run_environment", "added_at")
          VALUES (${projectId}, ${projectId}, ${`/work/${projectId}`}, 'main', 'MI', 'teal',
            'npm ci', 'push-and-pull-request', 'full', true, 'on', now())`,
      );
      await transaction.execute(
        sql`INSERT INTO "pull_requests" ("id", "project_id", "task_id", "remote_url", "number",
            "url", "title", "branch", "base_branch", "opened_at", "state", "checks", "mergeable")
          VALUES (${randomUUID()}, ${projectId}, ${randomUUID()}, ${`https://github.com/o/${projectId}.git`},
            1, 'https://github.com/o/r/pull/1', 'T', 'office/x', 'main', now(), 'open', 'unknown', 'unknown')`,
      );
      for (const statement of migration.split("--> statement-breakpoint")) {
        await transaction.execute(sql.raw(statement));
      }
      const { rows } = await transaction.execute<{ recommended_merge_method: string | null }>(
        sql`SELECT "recommended_merge_method" FROM "pull_requests" WHERE "project_id" = ${projectId}`,
      );
      return rows.map((row) => row.recommended_merge_method);
    });

    expect(methods).toEqual([null]);
  });
});
