import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, inArray } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { ScoringRun, ScoringRunEnd } from "../../domain/experiment-start.js";
import { ScoringRunRepository } from "../../ports/scoring-run-repository.js";
import { experimentScores as scores } from "./experiments.schema.js";

@Injectable()
export class PostgresScoringRunRepository extends ScoringRunRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async of(experimentIds: readonly string[]): Promise<ReadonlyMap<string, readonly ScoringRun[]>> {
    if (experimentIds.length === 0) return new Map();
    // Without the outputs, which are long and read one at a time.
    const rows = await this.database
      .select({
        experimentId: scores.experimentId,
        id: scores.id,
        position: scores.position,
        step: scores.step,
        startedAt: scores.startedAt,
        endedAt: scores.endedAt,
        exitCode: scores.exitCode,
        readings: scores.readings,
        failed: scores.failed,
      })
      .from(scores)
      .where(inArray(scores.experimentId, [...experimentIds]))
      .orderBy(asc(scores.position));
    const runs = new Map<string, ScoringRun[]>();
    for (const { experimentId, endedAt, exitCode, readings, failed, ...run } of rows) {
      const end = endedAt && { endedAt, exitCode, readings, failed };
      runs.set(experimentId, [...(runs.get(experimentId) ?? []), { ...run, end }]);
    }
    return runs;
  }

  async output(experimentId: string, runId: string): Promise<string | undefined> {
    const [row] = await this.database
      .select({ output: scores.output })
      .from(scores)
      .where(and(eq(scores.experimentId, experimentId), eq(scores.id, runId)));
    return row?.output;
  }

  async add(experimentId: string, { id, position, step, startedAt }: ScoringRun): Promise<void> {
    await this.database.insert(scores).values({ id, experimentId, position, step, startedAt });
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

  async removeAll(experimentId: string): Promise<void> {
    await this.database.delete(scores).where(eq(scores.experimentId, experimentId));
  }
}
