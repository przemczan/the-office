import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { INestApplication } from "@nestjs/common";
import { inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { rolledBackMigration } from "../../../../../test/test-database.js";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { anInitiative, aTask } from "../../domain/work.fixtures.js";
import { initiatives, tasks } from "./work.schema.js";
import { toInitiativeRow, toTaskRow } from "./work-rows.js";

let app: INestApplication;
let database: Database;

beforeAll(async () => {
  ({ app } = await startTestApplication({ database: true }));
  database = app.get(DATABASE);
});

afterAll(async () => {
  await app.close();
});

describe("migration 0241", () => {
  it("adds the switches and the History table, and keeps the Tasks in Planning in Auto mode as they were", async () => {
    const migration = await readFile(
      new URL("../../../../../drizzle/0241_auto_mode_switches.sql", import.meta.url),
      "utf8",
    );
    let nextOrder = 0;
    const task = (state: "planning" | "backlog", plannedInAutoMode: boolean) =>
      aTask({
        id: randomUUID(),
        title: `Task ${randomUUID()}`,
        state,
        order: `a${Date.now().toString(36)}${nextOrder++}`,
        plannedInAutoMode,
        ownAutoMode: null,
      });
    const [planningOn, planningOff, backlogOn] = [
      task("planning", true),
      task("planning", false),
      task("backlog", true),
    ];
    const initiative = anInitiative({
      id: randomUUID(),
      originIdeaId: undefined,
      name: `Sync ${randomUUID()}`,
    });

    const read = await rolledBackMigration(database, async (transaction) => {
      await transaction.insert(initiatives).values(toInitiativeRow(initiative));
      await transaction.insert(tasks).values([planningOn, planningOff, backlogOn].map(toTaskRow));
      // The tables of the release before: none of the new columns, no History table.
      await transaction.execute(sql`DROP TABLE "auto_mode_changes"`);
      await transaction.execute(sql`ALTER TABLE "tasks" DROP COLUMN "own_auto_mode"`);
      await transaction.execute(sql`ALTER TABLE "initiatives" DROP COLUMN "auto_mode"`);
      for (const statement of migration.split("--> statement-breakpoint")) {
        await transaction.execute(sql.raw(statement));
      }
      const taskRows = await transaction.execute<{
        id: string;
        own_auto_mode: boolean | null;
        auto_mode: boolean;
      }>(
        sql`SELECT "id", "own_auto_mode", "auto_mode" FROM "tasks"
            WHERE "id" IN (${sql.join(
              [planningOn, planningOff, backlogOn].map(({ id }) => sql`${id}`),
              sql`, `,
            )})`,
      );
      const initiativeRows = await transaction
        .select({ autoMode: sql<boolean>`"auto_mode"` })
        .from(initiatives)
        .where(inArray(initiatives.id, [initiative.id]));
      const history = await transaction.execute<{ count: string }>(
        sql`SELECT count(*) AS "count" FROM "auto_mode_changes"`,
      );
      return { taskRows: taskRows.rows, initiativeRows, history: history.rows };
    });

    const own = new Map(read.taskRows.map((row) => [row.id, row.own_auto_mode]));
    expect(own.get(planningOn.id)).toBe(true);
    expect(own.get(planningOff.id)).toBeNull();
    expect(own.get(backlogOn.id)).toBeNull();
    // The old column stays as it was, for the release before.
    expect(read.taskRows.find(({ id }) => id === backlogOn.id)?.auto_mode).toBe(true);
    expect(read.initiativeRows).toEqual([{ autoMode: false }]);
    expect(read.history).toEqual([{ count: "0" }]);
  });
});
