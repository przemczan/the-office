import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import {
  NO_FINAL_CHECK_RUN,
  type FinalCheckRecord,
  type FinalCheckRun,
} from "../../domain/final-check-run.js";
import type { FinalCheck } from "../../domain/final-check.js";
import { FinalCheckRepository } from "../../ports/final-check-repository.js";
import {
  experimentFinalChecks as finalChecks,
  experiments,
  type KeptFinalCheckRun,
} from "./experiments.schema.js";
import { withoutItsValues } from "./without-its-values.js";

@Injectable()
export class PostgresFinalCheckRepository extends FinalCheckRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async find(experimentId: string): Promise<FinalCheck | undefined> {
    const [row] = await withoutItsValues(() =>
      this.database
        .select(FINAL_CHECK_COLUMNS)
        .from(finalChecks)
        .where(eq(finalChecks.experimentId, experimentId)),
    );
    return row;
  }

  async save(experimentId: string, finalCheck: FinalCheck): Promise<void> {
    await withoutItsValues(() =>
      this.database
        .insert(finalChecks)
        .values({ experimentId, ...finalCheck })
        .onConflictDoUpdate({ target: finalChecks.experimentId, set: { ...finalCheck } }),
    );
  }

  async remove(experimentId: string): Promise<void> {
    await this.database.delete(finalChecks).where(eq(finalChecks.experimentId, experimentId));
  }

  async dataFolders(): Promise<readonly string[]> {
    const rows = await withoutItsValues(() =>
      this.database
        .selectDistinct({ folder: finalChecks.dataFolder })
        .from(finalChecks)
        .where(isNotNull(finalChecks.dataFolder)),
    );
    return rows.flatMap(({ folder }) => folder ?? []);
  }

  async record(experimentId: string): Promise<FinalCheckRecord> {
    const [row] = await withoutItsValues(() =>
      this.database
        .select({
          atStart: finalChecks.atStart,
          atEnd: finalChecks.atEnd,
          askedAt: finalChecks.askedAt,
        })
        .from(finalChecks)
        .where(eq(finalChecks.experimentId, experimentId)),
    );
    if (!row) return NO_FINAL_CHECK_RUN;
    return {
      atStart: row.atStart && runOf(row.atStart),
      atEnd: row.atEnd && row.atEnd.map(runOf),
      askedAt: row.askedAt,
    };
  }

  async saveRecord(
    experimentId: string,
    { atStart, atEnd, askedAt }: Partial<FinalCheckRecord>,
  ): Promise<void> {
    await withoutItsValues(() =>
      this.database
        .update(finalChecks)
        .set({
          ...(atStart !== undefined && { atStart: atStart && keptOf(atStart) }),
          ...(atEnd !== undefined && { atEnd: atEnd && atEnd.map(keptOf) }),
          ...(askedAt !== undefined && { askedAt }),
        })
        .where(eq(finalChecks.experimentId, experimentId)),
    );
  }

  async asked(): Promise<readonly string[]> {
    const rows = await withoutItsValues(() =>
      this.database
        .select({ experimentId: finalChecks.experimentId })
        .from(finalChecks)
        .where(isNotNull(finalChecks.askedAt))
        .orderBy(asc(finalChecks.askedAt)),
    );
    return rows.map(({ experimentId }) => experimentId);
  }

  async removeOutputsOfEnded(before: Date): Promise<void> {
    const ended = this.database
      .select({ id: experiments.id })
      .from(experiments)
      .where(lt(experiments.endedAt, before));
    await withoutItsValues(() =>
      this.database
        .update(finalChecks)
        .set({
          atStart: sql`jsonb_set(${finalChecks.atStart}, '{output}', '""')`,
          atEnd: sql`(
            select jsonb_agg(
              case when (run ->> 'endedAt')::timestamptz < ${before.toISOString()}::timestamptz
                then jsonb_set(run, '{output}', '""') else run end
              order by place)
            from jsonb_array_elements(${finalChecks.atEnd}) with ordinality as runs(run, place))`,
        })
        .where(and(inArray(finalChecks.experimentId, ended), isNull(finalChecks.askedAt))),
    );
  }

  async dropUnfinished(): Promise<void> {
    await withoutItsValues(() =>
      this.database
        .update(finalChecks)
        .set({ atStart: null })
        .where(sql`${finalChecks.atStart} @> '{"endedAt": null}'`),
    );
    await withoutItsValues(() =>
      this.database
        .update(finalChecks)
        .set({ atEnd: null })
        .where(sql`${finalChecks.atEnd} @> ${ONE_UNFINISHED}`),
    );
  }
}

/** What `at_end` holds while one of its runs hasn't ended. */
export const ONE_UNFINISHED = sql.raw(`'[{"endedAt": null}]'::jsonb`);

/** What is set up of a final check, without what came of it. */
export const FINAL_CHECK_COLUMNS = {
  commandLine: finalChecks.commandLine,
  better: finalChecks.better,
  label: finalChecks.label,
  timeLimitMinutes: finalChecks.timeLimitMinutes,
  dataFolder: finalChecks.dataFolder,
};

function runOf({ startedAt, endedAt, ...run }: KeptFinalCheckRun): FinalCheckRun {
  return {
    ...run,
    startedAt: startedAt === null ? null : new Date(startedAt),
    endedAt: endedAt === null ? null : new Date(endedAt),
  };
}

function keptOf({ startedAt, endedAt, ...run }: FinalCheckRun): KeptFinalCheckRun {
  return {
    ...run,
    startedAt: startedAt?.toISOString() ?? null,
    endedAt: endedAt?.toISOString() ?? null,
  };
}
