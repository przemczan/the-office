import { Inject, Injectable } from "@nestjs/common";
import { asc, eq } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { RoutineFinding } from "../../domain/routine-finding.js";
import { RoutineFindingRepository } from "../../ports/routine-finding-repository.js";
import { routineFindings } from "./routines.schema.js";

const OLDEST_FIRST = [asc(routineFindings.runNumber), asc(routineFindings.foundAt)];

@Injectable()
export class PostgresRoutineFindingRepository extends RoutineFindingRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async listOf(routineId: string): Promise<readonly RoutineFinding[]> {
    const rows = await this.database
      .select()
      .from(routineFindings)
      .where(eq(routineFindings.routineId, routineId))
      .orderBy(...OLDEST_FIRST);
    return rows.map(findingOf);
  }

  async ofTask(taskId: string): Promise<readonly RoutineFinding[]> {
    const rows = await this.database
      .select()
      .from(routineFindings)
      .where(eq(routineFindings.taskId, taskId))
      .orderBy(...OLDEST_FIRST);
    return rows.map(findingOf);
  }

  async put(finding: RoutineFinding): Promise<void> {
    const { routineId, runNumber, key, ...kept } = finding;
    const found = { ...kept, cameBackFromTaskId: finding.cameBackFromTaskId ?? null };
    await this.database
      .insert(routineFindings)
      .values({ routineId, runNumber, key, ...found })
      .onConflictDoUpdate({
        target: [routineFindings.routineId, routineFindings.runNumber, routineFindings.key],
        set: found,
      });
  }
}

function findingOf(row: typeof routineFindings.$inferSelect): RoutineFinding {
  return { ...row, cameBackFromTaskId: row.cameBackFromTaskId ?? undefined };
}
