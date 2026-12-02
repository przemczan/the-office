import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { INestApplication } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { rolledBackMigration } from "../../../../../test/test-database.js";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { Task } from "../../domain/task.js";
import { aTask } from "../../domain/work.fixtures.js";
import { tasks } from "./work.schema.js";
import { toTaskRow, type Transaction } from "./work-rows.js";

let app: INestApplication;
let database: Database;

beforeAll(async () => {
  ({ app } = await startTestApplication({ database: true }));
  database = app.get(DATABASE);
});

afterAll(async () => {
  await app.close();
});

/** The tasks table as it was before migration 0238: no source branch, no Publish a branch choices. */
async function columnsBefore(transaction: Transaction): Promise<void> {
  await transaction.execute(sql.raw(`DROP INDEX "tasks_open_publish_branch_per_source"`));
  for (const column of ["source_branch", "publish_branch"]) {
    await transaction.execute(sql.raw(`ALTER TABLE "tasks" DROP COLUMN "${column}"`));
  }
}

/** Whether the insert is refused, undone by its own savepoint so the replay goes on. */
async function refused(transaction: Transaction, task: Task): Promise<boolean> {
  try {
    await transaction.transaction(async (inner) => {
      await inner.insert(tasks).values(toTaskRow(task));
    });
    return false;
  } catch {
    return true;
  }
}

describe("migration 0238", () => {
  it("adds nullable columns, and one open Publish a branch Task per source branch of a Project", async () => {
    const migration = await readFile(
      new URL("../../../../../drizzle/0238_publish_a_branch_tasks.sql", import.meta.url),
      "utf8",
    );
    const projectId = `project-${randomUUID()}`;
    const aNewTask = (fields: Partial<Task> = {}): Task =>
      aTask({ id: randomUUID(), projectId, order: `zz${randomUUID()}`, ...fields });
    const publishing = (fields: Partial<Task> = {}): Task =>
      aNewTask({
        madeFor: "publish-branch",
        state: "ready",
        sourceBranch: "feature/export",
        targetBranch: "main",
        publishBranch: { action: "merge", commits: "squash", skippedStageKeys: [] },
        ...fields,
      });
    const before = aNewTask();
    const first = publishing();

    const after = await rolledBackMigration(database, async (transaction) => {
      // A row the release before wrote, its new columns then dropped with what they held.
      await transaction.insert(tasks).values(toTaskRow(before));
      await columnsBefore(transaction);
      for (const statement of migration.split("--> statement-breakpoint")) {
        await transaction.execute(sql.raw(statement));
      }
      const { rows: nullable } = await transaction.execute<{
        column_name: string;
        is_nullable: string;
      }>(
        sql`SELECT column_name, is_nullable FROM information_schema.columns
            WHERE table_name = 'tasks' AND column_name IN ('source_branch', 'publish_branch')
            ORDER BY column_name`,
      );
      const [kept] = await transaction
        .select({ sourceBranch: tasks.sourceBranch, publishBranch: tasks.publishBranch })
        .from(tasks)
        .where(eq(tasks.id, before.id));
      await transaction.insert(tasks).values(toTaskRow(first));
      const secondOpen = await refused(transaction, publishing());
      const otherSource = await refused(transaction, publishing({ sourceBranch: "release" }));
      await transaction.update(tasks).set({ state: "done" }).where(eq(tasks.id, first.id));
      const afterDone = await refused(transaction, publishing());
      return {
        nullable: nullable.map((row) => [row.column_name, row.is_nullable]),
        kept,
        secondOpen,
        otherSource,
        afterDone,
      };
    });

    expect(after).toEqual({
      nullable: [
        ["publish_branch", "YES"],
        ["source_branch", "YES"],
      ],
      kept: { sourceBranch: null, publishBranch: null },
      secondOpen: true,
      otherSource: false,
      afterDone: false,
    });
  });
});
