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
    new URL("../../../../../drizzle/0252_waits.sql", import.meta.url),
    "utf8",
  );
  return text.split("--> statement-breakpoint").map((statement) => statement.trim());
}

describe("migration 0252", () => {
  it("only adds what the release before doesn't read: the waits and their History", async () => {
    // Expand only: new tables and their indexes, nothing the release before reads is changed.
    expect(
      (await migration()).every((statement) => /^CREATE (TABLE|INDEX) "/.test(statement)),
    ).toBe(true);
  });

  it("makes the waits' tables, one wait per pair of records", async () => {
    const [waiting, waitsFor] = [randomUUID(), randomUUID()];
    const statements = await migration();

    const outcome = await rolledBackMigration(database, async (transaction) => {
      await transaction.execute(sql`DROP TABLE "waits"`);
      await transaction.execute(sql`DROP TABLE "wait_changes"`);
      for (const statement of statements) await transaction.execute(sql.raw(statement));
      const insertWait = sql`INSERT INTO "waits"
          ("waiting_kind", "waiting_id", "waits_for_kind", "waits_for_id", "added_at", "added_by")
          VALUES ('initiative', ${waiting}, 'idea', ${waitsFor}, now(), '{"kind":"user","user":null}'::jsonb)`;
      await transaction.execute(insertWait);
      await transaction.execute(
        sql`INSERT INTO "wait_changes"
            ("record_kind", "record_id", "change", "name", "changed_at", "changed_by")
            VALUES ('initiative', ${waiting}, 'added', 'Dark mode', now(), '{"kind":"user","user":null}'::jsonb)`,
      );
      await transaction.execute(sql`SAVEPOINT "twice"`);
      const twice = await transaction.execute(insertWait).then(
        () => "kept",
        () => "refused",
      );
      await transaction.execute(sql`ROLLBACK TO SAVEPOINT "twice"`);
      const counts = await transaction.execute<{ waits: number; changes: number }>(
        sql`SELECT
              (SELECT count(*)::int FROM "waits" WHERE "waiting_id" = ${waiting}) AS "waits",
              (SELECT count(*)::int FROM "wait_changes" WHERE "record_id" = ${waiting}) AS "changes"`,
      );
      return { twice, counts: counts.rows[0] };
    });

    expect(outcome).toEqual({ twice: "refused", counts: { waits: 1, changes: 1 } });
  });
});
