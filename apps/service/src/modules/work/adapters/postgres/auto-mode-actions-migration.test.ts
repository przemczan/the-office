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

describe("migration 0243", () => {
  it("only adds the table of Auto mode actions, empty", async () => {
    const migration = await readFile(
      new URL("../../../../../drizzle/0243_auto_mode_actions.sql", import.meta.url),
      "utf8",
    );

    const count = await rolledBackMigration(database, async (transaction) => {
      // The tables of the release before: no table of Auto mode actions.
      await transaction.execute(sql`DROP TABLE "auto_mode_actions"`);
      for (const statement of migration.split("--> statement-breakpoint")) {
        await transaction.execute(sql.raw(statement));
      }
      const rows = await transaction.execute<{ count: string }>(
        sql`SELECT count(*) AS "count" FROM "auto_mode_actions"`,
      );
      return rows.rows;
    });

    expect(count).toEqual([{ count: "0" }]);
  });
});
