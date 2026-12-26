import { Inject, Injectable } from "@nestjs/common";
import { asc, eq, isNotNull, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { recordSettingChange } from "../../../projects/index.js";
import { fieldsOf, type Routine } from "../../domain/routine.js";
import { RoutineRepository, type RoutineChangeRecord } from "../../ports/routine-repository.js";
import { routines } from "./routines.schema.js";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Row = typeof routines.$inferSelect;

@Injectable()
export class PostgresRoutineRepository extends RoutineRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async listOf(projectId: string): Promise<readonly Routine[]> {
    const rows = await this.database
      .select()
      .from(routines)
      .where(eq(routines.projectId, projectId))
      .orderBy(asc(sql`lower(${routines.title})`));
    return rows.map(routineOf);
  }

  async namingPipeline(pipelineId: string): Promise<readonly Routine[]> {
    const rows = await this.database
      .select()
      .from(routines)
      .where(eq(routines.pipelineId, pipelineId))
      .orderBy(asc(sql`lower(${routines.title})`));
    return rows.map(routineOf);
  }

  async listOn(): Promise<readonly Routine[]> {
    const rows = await this.database.select().from(routines).where(isNotNull(routines.onSince));
    return rows.map(routineOf);
  }

  async find(id: string): Promise<Routine | undefined> {
    const [row] = await this.database.select().from(routines).where(eq(routines.id, id));
    return row && routineOf(row);
  }

  add(routine: Routine, record: RoutineChangeRecord): Promise<void> {
    return this.recorded(routine, record, async (transaction) => {
      await transaction.insert(routines).values(rowOf(routine));
    });
  }

  save(routine: Routine, record: RoutineChangeRecord): Promise<void> {
    return this.recorded(routine, record, async (transaction) => {
      await transaction.update(routines).set(rowOf(routine)).where(eq(routines.id, routine.id));
    });
  }

  remove(routine: Routine, record: RoutineChangeRecord): Promise<void> {
    return this.recorded(routine, record, async (transaction) => {
      await transaction.delete(routines).where(eq(routines.id, routine.id));
    });
  }

  private recorded(
    routine: Routine,
    record: RoutineChangeRecord,
    write: (transaction: Transaction) => Promise<void>,
  ): Promise<void> {
    return this.database.transaction(async (transaction) => {
      await write(transaction);
      const change = { setting: "routines" as const, ...record };
      await recordSettingChange(transaction, routine.projectId, change, undefined, undefined);
    });
  }
}

function rowOf(routine: Routine): typeof routines.$inferInsert {
  return {
    ...fieldsOf(routine),
    id: routine.id,
    projectId: routine.projectId,
    onSince: routine.onSince ?? null,
    confirmedBy: routine.confirmation?.by ?? null,
    confirmedAt: routine.confirmation?.at ?? null,
    confirmablePartsSavedAt: routine.confirmablePartsSavedAt,
    scheduleSavedAt: routine.scheduleSavedAt,
  };
}

function routineOf(row: Row): Routine {
  return {
    ...fieldsOf(row),
    id: row.id,
    projectId: row.projectId,
    onSince: row.onSince ?? undefined,
    confirmation:
      row.confirmedBy && row.confirmedAt ? { by: row.confirmedBy, at: row.confirmedAt } : undefined,
    confirmablePartsSavedAt: row.confirmablePartsSavedAt,
    scheduleSavedAt: row.scheduleSavedAt,
  };
}
