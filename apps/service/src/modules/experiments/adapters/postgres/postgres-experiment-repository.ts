import { Inject, Injectable } from "@nestjs/common";
import { desc, eq, isNotNull } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { ExperimentStart } from "../../domain/experiment-start.js";
import { setupOf, type Experiment, type ExperimentState } from "../../domain/experiment.js";
import { ExperimentRepository, type KeptExperiment } from "../../ports/experiment-repository.js";
import { experimentFinalChecks, experiments } from "./experiments.schema.js";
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
        .select()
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

  async remove(id: string): Promise<void> {
    await this.database.delete(experiments).where(eq(experiments.id, id));
  }

  private select() {
    return this.database
      .select({
        experiment: experiments,
        hasFinalCheck: isNotNull(experimentFinalChecks.experimentId).mapWith(Boolean),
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
}: {
  experiment: typeof experiments.$inferSelect;
  hasFinalCheck: boolean;
}): KeptExperiment {
  const { id, projectId, state, setUpBy, createdAt, changedAt } = row;
  const experiment = { ...setupOf(row), id, projectId, state, setUpBy, createdAt, changedAt };
  return { experiment, hasFinalCheck, start: startOf(row) };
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
