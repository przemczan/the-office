import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { INestApplication } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { rolledBackMigration } from "../../../../../test/test-database.js";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { builtInPipelines } from "../../domain/built-in-pipelines.js";
import { builtInStageTemplates } from "../../domain/built-in-stage-templates.js";
import type { Stage } from "../../domain/stage.js";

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
type Budgets = Readonly<Record<string, number>>;

/** The built-in numbers before 0257, by Pipeline and Stage key, where they differ from today's. */
const OLD_BUDGETS: Readonly<Record<string, Budgets>> = {
  full: { "review-and-fix": 370_000, "office:resolve": 620_000 },
  "quick-fix": { "office:resolve": 450_000 },
  document: { "review-and-fix": 120_000 },
  onboard: { "office:resolve": 400_000 },
  "set-up-run-environment": { "office:resolve": 400_000 },
};

const OLD_TEMPLATE_BUDGETS: Budgets = { "review-and-fix": 370_000, resolve: 620_000 };

const EDITED = 1_500_000;

/** The built-in's Stages, those `budgets` names holding its numbers. */
function stagesWith(pipeline: string, budgets: Budgets): readonly Stage[] {
  const stages = builtInPipelines.find(({ id }) => id === pipeline)?.stages ?? [];
  return stages.map((stage) =>
    stage.kind === "agent" ? { ...stage, budget: budgets[stage.key] ?? stage.budget } : stage,
  );
}

async function storeStages(
  transaction: Transaction,
  id: string,
  stages: readonly Stage[],
): Promise<void> {
  await transaction.execute(
    sql`INSERT INTO "pipelines" ("id", "name", "description", "stages")
      VALUES (${id}, ${id}, '', ${JSON.stringify(stages)}::jsonb)
      ON CONFLICT ("id") DO UPDATE SET "stages" = excluded."stages"`,
  );
}

async function storedStages(transaction: Transaction, id: string): Promise<readonly Stage[]> {
  const { rows } = await transaction.execute<{ stages: Stage[] }>(
    sql`SELECT "stages" FROM "pipelines" WHERE "id" = ${id}`,
  );
  return rows[0]?.stages ?? [];
}

async function setTemplateBudget(transaction: Transaction, id: string, budget: number) {
  await transaction.execute(
    sql`UPDATE "stage_templates" SET "stage" = jsonb_set("stage", '{budget}', to_jsonb(${budget}::integer)) WHERE "id" = ${id}`,
  );
}

async function templateBudgets(transaction: Transaction): Promise<Budgets> {
  const { rows } = await transaction.execute<{ id: string; budget: number }>(
    sql`SELECT "id", ("stage" ->> 'budget')::integer AS "budget" FROM "stage_templates" WHERE "stage" ->> 'kind' = 'agent'`,
  );
  return Object.fromEntries(rows.map(({ id, budget }) => [id, budget]));
}

async function applyMigration(transaction: Transaction): Promise<void> {
  const migration = await readFile(
    new URL("../../../../../drizzle/0257_stage_budgets_of_their_own.sql", import.meta.url),
    "utf8",
  );
  for (const statement of migration.split("--> statement-breakpoint")) {
    await transaction.execute(sql.raw(statement));
  }
}

const builtInTemplateBudgets: Budgets = Object.fromEntries(
  builtInStageTemplates.flatMap(({ id, stage }) =>
    stage.kind === "agent" ? [[id, stage.budget]] : [],
  ),
);

function reviewBudgets(stages: readonly Stage[]): readonly number[] {
  return stages.flatMap((stage) =>
    stage.kind === "agent" && stage.key === "review-and-fix" ? [stage.budget] : [],
  );
}

describe("migration 0257", () => {
  it("leaves a new install's Pipelines and Stage templates with the built-in budgets", async () => {
    const seeded = await rolledBackMigration(database, async (transaction) => ({
      templates: await templateBudgets(transaction),
      full: await storedStages(transaction, "full"),
      document: await storedStages(transaction, "document"),
    }));

    expect(seeded.templates).toMatchObject(builtInTemplateBudgets);
    expect(reviewBudgets(seeded.full)).toEqual([120_000]);
    expect(reviewBudgets(seeded.document)).toEqual([40_000]);
  });

  it("gives each Stage holding its old built-in number its own amount, and changes nothing else", async () => {
    const after = await rolledBackMigration(database, async (transaction) => {
      for (const { id } of builtInPipelines) {
        await storeStages(transaction, id, stagesWith(id, OLD_BUDGETS[id] ?? {}));
      }
      for (const [id, budget] of Object.entries(OLD_TEMPLATE_BUDGETS)) {
        await setTemplateBudget(transaction, id, budget);
      }
      await applyMigration(transaction);
      const pipelines = [];
      for (const { id } of builtInPipelines) {
        pipelines.push({ id, stages: await storedStages(transaction, id) });
      }
      return { pipelines, templates: await templateBudgets(transaction) };
    });

    expect(after.pipelines).toEqual(builtInPipelines.map(({ id, stages }) => ({ id, stages })));
    expect(after.templates).toMatchObject(builtInTemplateBudgets);
  });

  it("keeps numbers the user edited, their own Pipelines and Tasks' own Stages", async () => {
    const edited = stagesWith("full", { "review-and-fix": EDITED, "office:resolve": EDITED });
    const old = stagesWith("full", OLD_BUDGETS.full ?? {});
    const taskId = randomUUID();
    const after = await rolledBackMigration(database, async (transaction) => {
      await storeStages(transaction, "full", edited);
      await storeStages(transaction, "mine", old);
      await setTemplateBudget(transaction, "resolve", EDITED);
      await transaction.execute(
        sql`INSERT INTO "tasks" ("id", "title", "project_id", "state", "priority", "order_key", "plan", "pipeline_id", "created_by", "created_at")
          VALUES (${taskId}, 'Build', 'admin-panel', 'ready', 'normal', ${`z${taskId}`}, '', 'full', '{"kind":"office"}'::jsonb, now())`,
      );
      await transaction.execute(
        sql`INSERT INTO "task_stages" ("task_id", "pipeline_id", "stages", "made_at")
          VALUES (${taskId}, 'full', ${JSON.stringify(old)}::jsonb, now())`,
      );
      await applyMigration(transaction);
      const { rows } = await transaction.execute<{ stages: Stage[] }>(
        sql`SELECT "stages" FROM "task_stages" WHERE "task_id" = ${taskId}`,
      );
      return {
        full: await storedStages(transaction, "full"),
        mine: await storedStages(transaction, "mine"),
        task: rows[0]?.stages,
        resolve: (await templateBudgets(transaction)).resolve,
      };
    });

    expect(after).toEqual({ full: edited, mine: old, task: old, resolve: EDITED });
  });
});
