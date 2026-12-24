import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, isNotNull, isNull, type SQL } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { UserRef } from "../../domain/author.js";
import type { CheckYourselfPlace, CheckYourselfStatement } from "../../domain/check-yourself.js";
import { CheckYourselfRepository } from "../../ports/check-yourself-repository.js";
import { checkYourselfStatements, tasks } from "./work.schema.js";

@Injectable()
export class PostgresCheckYourselfRepository extends CheckYourselfRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async of(taskId: string): Promise<readonly CheckYourselfStatement[]> {
    const rows = await this.database
      .select({
        kept: checkYourselfStatements,
        bugTask: { id: tasks.id, title: tasks.title },
      })
      .from(checkYourselfStatements)
      .leftJoin(tasks, eq(tasks.id, checkYourselfStatements.bugTaskId))
      .where(eq(checkYourselfStatements.taskId, taskId))
      .orderBy(asc(checkYourselfStatements.number));
    return rows.map(({ kept, bugTask }) => ({
      number: kept.number,
      statement: kept.statement,
      reason: kept.reason,
      why: kept.why ?? undefined,
      ticked: kept.tickedAt ? { by: kept.tickedBy ?? undefined, at: kept.tickedAt } : undefined,
      bugTask: bugTask ?? undefined,
    }));
  }

  async tick(place: CheckYourselfPlace, by: UserRef, at: Date): Promise<boolean> {
    return this.change(place, isNull(checkYourselfStatements.tickedAt), {
      tickedAt: at,
      tickedBy: by,
    });
  }

  async untick(place: CheckYourselfPlace): Promise<boolean> {
    return this.change(place, isNotNull(checkYourselfStatements.tickedAt), {
      tickedAt: null,
      tickedBy: null,
    });
  }

  private async change(
    { taskId, number }: CheckYourselfPlace,
    whileIt: SQL,
    to: Pick<typeof checkYourselfStatements.$inferInsert, "tickedAt" | "tickedBy">,
  ): Promise<boolean> {
    const changed = await this.database
      .update(checkYourselfStatements)
      .set(to)
      .where(
        and(
          eq(checkYourselfStatements.taskId, taskId),
          eq(checkYourselfStatements.number, number),
          whileIt,
        ),
      )
      .returning({ number: checkYourselfStatements.number });
    return changed.length > 0;
  }
}
