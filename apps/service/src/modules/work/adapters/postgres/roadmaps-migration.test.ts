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

async function migration(): Promise<string[]> {
  const text = await readFile(
    new URL("../../../../../drizzle/0253_roadmaps.sql", import.meta.url),
    "utf8",
  );
  return text.split("--> statement-breakpoint").map((statement) => statement.trim());
}

describe("migration 0253", () => {
  it("only adds what the release before doesn't read: Roadmaps, their items and History", async () => {
    // Expand only: new tables, their indexes and the items' key to their Roadmap.
    expect(
      (await migration()).every(
        (statement) =>
          /^CREATE (UNIQUE )?(TABLE|INDEX) "/.test(statement) ||
          /^ALTER TABLE "roadmap_items" ADD CONSTRAINT "[a-z_]+_fk" FOREIGN KEY/.test(statement),
      ),
    ).toBe(true);
  });

  it("makes the Roadmaps' tables, an Idea or Initiative in one Roadmap at most", async () => {
    const [first, second, idea] = [randomUUID(), randomUUID(), randomUUID()];
    const statements = await migration();
    const by = '{"kind":"user","user":null}';

    const outcome = await rolledBackMigration(database, async (transaction) => {
      await transaction.execute(sql`DROP TABLE "roadmap_item_changes"`);
      await transaction.execute(sql`DROP TABLE "roadmap_items"`);
      await transaction.execute(sql`DROP TABLE "roadmaps"`);
      for (const statement of statements) await transaction.execute(sql.raw(statement));
      for (const id of [first, second]) {
        await transaction.execute(
          sql`INSERT INTO "roadmaps" ("id", "name", "goal", "project_ids", "created_at", "created_by")
              VALUES (${id}, 'v1', 'A family can use it daily', ARRAY['app'], now(), ${by}::jsonb)`,
        );
      }
      const insertItem = (roadmapId: string) =>
        sql`INSERT INTO "roadmap_items" ("roadmap_id", "record_kind", "record_id", "added_at", "added_by")
            VALUES (${roadmapId}, 'idea', ${idea}, now(), ${by}::jsonb)`;
      await transaction.execute(insertItem(first));
      await transaction.execute(
        sql`INSERT INTO "roadmap_item_changes"
            ("record_kind", "record_id", "change", "roadmap_id", "roadmap_name", "changed_at", "changed_by")
            VALUES ('idea', ${idea}, 'added', ${first}, 'v1', now(), ${by}::jsonb)`,
      );
      await transaction.execute(sql`SAVEPOINT "twice"`);
      const twice = await transaction.execute(insertItem(second)).then(
        () => "kept",
        () => "refused",
      );
      await transaction.execute(sql`ROLLBACK TO SAVEPOINT "twice"`);
      const counts = await transaction.execute<{ items: number; changes: number }>(
        sql`SELECT
              (SELECT count(*)::int FROM "roadmap_items" WHERE "record_id" = ${idea}) AS "items",
              (SELECT count(*)::int FROM "roadmap_item_changes" WHERE "record_id" = ${idea}) AS "changes"`,
      );
      return { twice, counts: counts.rows[0] };
    });

    expect(outcome).toEqual({ twice: "refused", counts: { items: 1, changes: 1 } });
  });
});
