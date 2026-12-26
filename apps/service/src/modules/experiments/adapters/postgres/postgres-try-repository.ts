import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, inArray } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { Try } from "../../domain/experiment-try.js";
import { TryRepository } from "../../ports/try-repository.js";
import { experimentTries as tries } from "./experiments.schema.js";

@Injectable()
export class PostgresTryRepository extends TryRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async of(experimentId: string): Promise<readonly Try[]> {
    return (await this.ofEach([experimentId])).get(experimentId) ?? [];
  }

  async ofEach(experimentIds: readonly string[]): Promise<ReadonlyMap<string, readonly Try[]>> {
    if (experimentIds.length === 0) return new Map();
    const rows = await this.database
      .select()
      .from(tries)
      .where(inArray(tries.experimentId, [...experimentIds]))
      .orderBy(asc(tries.number));
    const byExperiment = new Map<string, Try[]>();
    for (const { experimentId, ...made } of rows) {
      byExperiment.set(experimentId, [...(byExperiment.get(experimentId) ?? []), made]);
    }
    return byExperiment;
  }

  async add(experimentId: string, made: Try): Promise<void> {
    await this.database.insert(tries).values({ ...made, experimentId });
  }

  async save(
    experimentId: string,
    number: number,
    changes: Partial<Omit<Try, "number">>,
  ): Promise<void> {
    await this.database.update(tries).set(changes).where(this.isTry(experimentId, number));
  }

  async remove(experimentId: string, number: number): Promise<void> {
    await this.database.delete(tries).where(this.isTry(experimentId, number));
  }

  private isTry(experimentId: string, number: number) {
    return and(eq(tries.experimentId, experimentId), eq(tries.number, number));
  }
}
