import { Inject, Injectable } from "@nestjs/common";
import { eq, isNotNull } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { FinalCheck } from "../../domain/final-check.js";
import { FinalCheckRepository } from "../../ports/final-check-repository.js";
import { experimentFinalChecks as finalChecks } from "./experiments.schema.js";
import { withoutItsValues } from "./without-its-values.js";

@Injectable()
export class PostgresFinalCheckRepository extends FinalCheckRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async find(experimentId: string): Promise<FinalCheck | undefined> {
    const [row] = await withoutItsValues(() =>
      this.database.select().from(finalChecks).where(eq(finalChecks.experimentId, experimentId)),
    );
    if (!row) return undefined;
    const { commandLine, better, label, timeLimitMinutes, dataFolder } = row;
    return { commandLine, better, label, timeLimitMinutes, dataFolder };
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
}
