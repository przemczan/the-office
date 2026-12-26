import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, isNull, lt, ne } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { ScoringRun, ScoringRunEnd } from "../../domain/experiment-start.js";
import type { TryRun } from "../../domain/experiment-try.js";
import { ScoringRunRepository, type RunOfTry } from "../../ports/scoring-run-repository.js";
import { experiments, experimentScores as scores } from "./experiments.schema.js";

/** Without the outputs, which are long and read one at a time. */
const COLUMNS = {
  experimentId: scores.experimentId,
  ofBest: scores.ofBest,
  id: scores.id,
  position: scores.position,
  step: scores.step,
  startedAt: scores.startedAt,
  endedAt: scores.endedAt,
  exitCode: scores.exitCode,
  readings: scores.readings,
  failed: scores.failed,
};

@Injectable()
export class PostgresScoringRunRepository extends ScoringRunRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async of(experimentIds: readonly string[]): Promise<ReadonlyMap<string, readonly ScoringRun[]>> {
    if (experimentIds.length === 0) return new Map();
    const rows = await this.database
      .select(COLUMNS)
      .from(scores)
      .where(and(inArray(scores.experimentId, [...experimentIds]), isNull(scores.tryNumber)))
      .orderBy(asc(scores.position));
    const runs = new Map<string, ScoringRun[]>();
    for (const row of rows) {
      runs.set(row.experimentId, [...(runs.get(row.experimentId) ?? []), runOf(row)]);
    }
    return runs;
  }

  async ofTry(experimentId: string, number: number): Promise<readonly TryRun[]> {
    const rows = await this.database
      .select(COLUMNS)
      .from(scores)
      .where(and(eq(scores.experimentId, experimentId), eq(scores.tryNumber, number)))
      .orderBy(asc(scores.position));
    return rows.map((row) => ({ ...runOf(row), ofBest: row.ofBest }));
  }

  async output(experimentId: string, runId: string): Promise<string | undefined> {
    const [row] = await this.database
      .select({ output: scores.output })
      .from(scores)
      .where(and(eq(scores.experimentId, experimentId), eq(scores.id, runId)));
    return row?.output;
  }

  async add(
    experimentId: string,
    { id, position, step, startedAt }: ScoringRun,
    of?: RunOfTry,
  ): Promise<void> {
    await this.database.insert(scores).values({
      id,
      experimentId,
      position,
      step,
      startedAt,
      ...(of && { tryNumber: of.number, ofBest: of.ofBest }),
    });
  }

  async end(
    runId: string,
    { endedAt, exitCode, readings, failed, output }: ScoringRunEnd & { readonly output: string },
  ): Promise<void> {
    await this.database
      .update(scores)
      .set({ endedAt, exitCode, readings, failed, output })
      .where(eq(scores.id, runId));
  }

  async removeOutputsOfEnded(before: Date): Promise<void> {
    const ended = this.database
      .select({ id: experiments.id })
      .from(experiments)
      .where(lt(experiments.endedAt, before));
    await this.database
      .update(scores)
      .set({ output: "" })
      .where(and(inArray(scores.experimentId, ended), ne(scores.output, "")));
  }

  async removeOfTry(experimentId: string, number: number): Promise<void> {
    await this.database
      .delete(scores)
      .where(and(eq(scores.experimentId, experimentId), eq(scores.tryNumber, number)));
  }

  async removeAll(experimentId: string): Promise<void> {
    await this.database.delete(scores).where(eq(scores.experimentId, experimentId));
  }
}

function runOf(
  row: Pick<typeof scores.$inferSelect, Exclude<keyof typeof COLUMNS, "experimentId" | "ofBest">>,
): ScoringRun {
  const { id, position, step, startedAt, endedAt, exitCode, readings, failed } = row;
  const end = endedAt && { endedAt, exitCode, readings, failed };
  return { id, position, step, startedAt, end };
}
