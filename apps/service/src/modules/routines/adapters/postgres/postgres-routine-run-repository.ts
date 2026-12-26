import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, isNull, lte, max, ne, or, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { RoutineRun, RoutineRunStart } from "../../domain/routine-run.js";
import { RoutineRunRepository } from "../../ports/routine-run-repository.js";
import { routineRuns, routines } from "./routines.schema.js";

type Row = typeof routineRuns.$inferSelect;

@Injectable()
export class PostgresRoutineRunRepository extends RoutineRunRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async listOf(routineId: string): Promise<readonly RoutineRun[]> {
    const rows = await this.database
      .select()
      .from(routineRuns)
      .where(eq(routineRuns.routineId, routineId))
      .orderBy(desc(routineRuns.number));
    return rows.map(runOf);
  }

  async lastDueAt(routineId: string): Promise<Date | undefined> {
    const [row] = await this.database
      .select({ lastDueAt: routines.lastDueAt })
      .from(routines)
      .where(eq(routines.id, routineId));
    return row?.lastDueAt ?? undefined;
  }

  async opening(): Promise<readonly RoutineRun[]> {
    const rows = await this.database
      .select()
      .from(routineRuns)
      .where(eq(routineRuns.start, "opening"))
      .orderBy(asc(routineRuns.dueAt));
    return rows.map(runOf);
  }

  add(run: Omit<RoutineRun, "number">, kept: number): Promise<RoutineRun> {
    const { routineId } = run;
    return this.database.transaction(async (transaction) => {
      const [last] = await transaction
        .select({ number: max(routineRuns.number) })
        .from(routineRuns)
        .where(eq(routineRuns.routineId, routineId));
      const numbered: RoutineRun = { ...run, number: (last?.number ?? 0) + 1 };
      await transaction.insert(routineRuns).values(rowOf(numbered));
      if (run.ranBy === undefined) {
        await transaction
          .update(routines)
          .set({ lastDueAt: run.dueAt })
          .where(eq(routines.id, routineId));
      }
      // The last run with a Task stays however many Skipped ones follow, and so does the one this run
      // was Skipped for, an earlier one when its Task was reopened: forgetting an open Task would let
      // a second be made.
      const [withTask] = await transaction
        .select({ number: max(routineRuns.number) })
        .from(routineRuns)
        .where(and(eq(routineRuns.routineId, routineId), eq(routineRuns.start, "opened")));
      await transaction
        .delete(routineRuns)
        .where(
          and(
            eq(routineRuns.routineId, routineId),
            lte(routineRuns.number, numbered.number - kept),
            ne(routineRuns.number, withTask?.number ?? 0),
            ...(run.start.kind === "skipped"
              ? [sql`${routineRuns.taskId} is distinct from ${run.start.openTaskId}`]
              : []),
          ),
        );
      return numbered;
    });
  }

  async markOpened(runId: string): Promise<void> {
    await this.database
      .update(routineRuns)
      .set({ start: "opened" })
      .where(and(eq(routineRuns.id, runId), eq(routineRuns.start, "opening")));
  }

  async markCouldNotStart(runId: string, reasons: readonly string[]): Promise<void> {
    await this.database
      .update(routineRuns)
      .set({ start: "could-not-start", reasons })
      .where(eq(routineRuns.id, runId));
  }

  async ofTask(taskId: string): Promise<RoutineRun | undefined> {
    const [row] = await this.database
      .select()
      .from(routineRuns)
      .where(eq(routineRuns.taskId, taskId));
    return row && runOf(row);
  }

  async tellOnce(routineId: string, reason: string): Promise<boolean> {
    const told = await this.database
      .update(routines)
      .set({ toldCouldNotStart: reason })
      .where(
        and(
          eq(routines.id, routineId),
          or(isNull(routines.toldCouldNotStart), sql`${routines.toldCouldNotStart} <> ${reason}`),
        ),
      )
      .returning({ id: routines.id });
    return told.length > 0;
  }

  async forgetTold(routineId: string): Promise<void> {
    await this.database
      .update(routines)
      .set({ toldCouldNotStart: null })
      .where(eq(routines.id, routineId));
  }
}

function rowOf({ start, ranBy, ...run }: RoutineRun): typeof routineRuns.$inferInsert {
  return {
    ...run,
    ranBy: ranBy ?? null,
    start: start.kind,
    taskId: start.kind === "skipped" ? null : (start.taskId ?? null),
    openTaskId: start.kind === "skipped" ? start.openTaskId : null,
    reasons: start.kind === "could-not-start" ? start.reasons : null,
  };
}

function runOf(row: Row): RoutineRun {
  const { id, routineId, number, dueAt, dueTimes } = row;
  return {
    id,
    routineId,
    number,
    dueAt,
    dueTimes,
    ranBy: row.ranBy ?? undefined,
    start: startOf(row),
  };
}

function startOf({ id, start, taskId, openTaskId, reasons }: Row): RoutineRunStart {
  if (start === "could-not-start") {
    return { kind: start, taskId: taskId ?? undefined, reasons: reasons ?? [] };
  }
  if (start === "skipped" && openTaskId !== null) return { kind: start, openTaskId };
  if (start !== "skipped" && taskId !== null) return { kind: start, taskId };
  throw new Error(`The Routine's run ${id} is ${start} with no Task.`);
}
