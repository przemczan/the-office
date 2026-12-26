import { Inject, Injectable } from "@nestjs/common";
import { desc, eq, isNotNull, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { Hold } from "../../domain/experiment-hold.js";
import type { ExperimentStart } from "../../domain/experiment-start.js";
import type { TriesProgress } from "../../domain/experiment-try.js";
import { setupOf, type Experiment, type ExperimentState } from "../../domain/experiment.js";
import { ExperimentRepository, type KeptExperiment } from "../../ports/experiment-repository.js";
import { experimentFinalChecks, experiments } from "./experiments.schema.js";
import { FINAL_CHECK_COLUMNS, ONE_UNFINISHED } from "./postgres-final-check-repository.js";
import { withoutItsValues } from "./without-its-values.js";

@Injectable()
export class PostgresExperimentRepository extends ExperimentRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async list(): Promise<readonly KeptExperiment[]> {
    return (await this.select().orderBy(desc(experiments.changedAt))).map(keptOf);
  }

  async find(id: string): Promise<KeptExperiment | undefined> {
    const [row] = await this.select().where(eq(experiments.id, id));
    return row && keptOf(row);
  }

  async add(experiment: Experiment, finalCheckOf?: string): Promise<void> {
    await this.database.transaction(async (transaction) => {
      await transaction.insert(experiments).values(rowOf(experiment));
      if (finalCheckOf === undefined) return;
      const [finalCheck] = await transaction
        .select(FINAL_CHECK_COLUMNS)
        .from(experimentFinalChecks)
        .where(eq(experimentFinalChecks.experimentId, finalCheckOf));
      if (!finalCheck) return;
      await withoutItsValues(() =>
        transaction
          .insert(experimentFinalChecks)
          .values({ ...finalCheck, experimentId: experiment.id }),
      );
    });
  }

  async save(experiment: Experiment): Promise<void> {
    await this.database
      .update(experiments)
      .set(rowOf(experiment))
      .where(eq(experiments.id, experiment.id));
  }

  async saveStart(
    id: string,
    state: ExperimentState,
    start: ExperimentStart | undefined,
  ): Promise<void> {
    await this.database
      .update(experiments)
      .set({
        state,
        startedAt: start?.startedAt ?? null,
        startPlan: start?.plan ?? null,
        startCommit: start?.commit ?? null,
        startScoredAt: start?.scoredAt ?? null,
        startFailure: start?.failure ?? null,
      })
      .where(eq(experiments.id, id));
  }

  async saveProgress(
    id: string,
    {
      hold,
      ...changes
    }: Partial<Omit<TriesProgress, "tokensSpent">> & { readonly state?: ExperimentState },
  ): Promise<void> {
    await this.database
      .update(experiments)
      .set({ ...changes, ...(hold && holdColumns(hold)) })
      .where(eq(experiments.id, id));
  }

  async addTokens(id: string, tokens: number): Promise<void> {
    await this.database
      .update(experiments)
      .set({ tokensSpent: sql`${experiments.tokensSpent} + ${tokens}` })
      .where(eq(experiments.id, id));
  }

  async remove(id: string): Promise<void> {
    await this.database.delete(experiments).where(eq(experiments.id, id));
  }

  private select() {
    return this.database
      .select({
        experiment: experiments,
        hasFinalCheck: isNotNull(experimentFinalChecks.experimentId).mapWith(Boolean),
        finalCheckHasRun:
          sql`${experimentFinalChecks.atEnd} is not null and not ${experimentFinalChecks.atEnd} @> ${ONE_UNFINISHED}`.mapWith(
            Boolean,
          ),
      })
      .from(experiments)
      .leftJoin(experimentFinalChecks, eq(experimentFinalChecks.experimentId, experiments.id));
  }
}

function rowOf(experiment: Experiment): typeof experiments.$inferInsert {
  const { id, projectId, state, setUpBy, createdAt, changedAt } = experiment;
  return { ...setupOf(experiment), id, projectId, state, setUpBy, createdAt, changedAt };
}

function keptOf({
  experiment: row,
  hasFinalCheck,
  finalCheckHasRun,
}: {
  experiment: typeof experiments.$inferSelect;
  hasFinalCheck: boolean;
  finalCheckHasRun: boolean;
}): KeptExperiment {
  const { id, projectId, state, setUpBy, createdAt, changedAt } = row;
  const experiment = { ...setupOf(row), id, projectId, state, setUpBy, createdAt, changedAt };
  return {
    experiment,
    hasFinalCheck,
    finalCheckHasRun,
    start: startOf(row),
    progress: progressOf(row),
  };
}

function holdColumns({ reason, until, heldFor }: Hold) {
  return { heldReason: reason, heldUntil: until, heldFor };
}

function startOf(row: typeof experiments.$inferSelect): ExperimentStart | undefined {
  const { startedAt, startPlan, startCommit, startScoredAt, startFailure } = row;
  if (!startedAt || !startPlan) return undefined;
  return {
    startedAt,
    plan: startPlan,
    commit: startCommit,
    scoredAt: startScoredAt,
    failure: startFailure,
  };
}

function progressOf(row: typeof experiments.$inferSelect): TriesProgress {
  return {
    threadId: row.threadId,
    varying: row.varying,
    spread: row.spread,
    stopAfterTry: row.stopAfterTry,
    tokensSpent: row.tokensSpent,
    sessionFull: row.sessionFull,
    hold: { reason: row.heldReason, until: row.heldUntil, heldFor: row.heldFor },
    gaveWay: row.gaveWay,
    capLiftedUntil: row.capLiftedUntil,
    endWords: row.endWords,
    result: row.result,
    endReason: row.endReason,
    endedAt: row.endedAt,
  };
}
