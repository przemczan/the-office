import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, getTableColumns, lt, or } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { RecordPlace } from "../../domain/tool-create.js";
import {
  AccessGivenRepository,
  type AccessGivenEntry,
} from "../../ports/access-given-repository.js";
import { shelfToolAccessGiven } from "./shelf-tools.schema.js";

@Injectable()
export class PostgresAccessGivenRepository extends AccessGivenRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly AccessGivenEntry[]> {
    const { toolId: ofTool, ...columns } = getTableColumns(shelfToolAccessGiven);
    const { at, id } = columns;
    return this.database
      .select(columns)
      .from(shelfToolAccessGiven)
      .where(
        and(
          eq(ofTool, toolId),
          after && or(lt(at, after.at), and(eq(at, after.at), lt(id, after.id))),
        ),
      )
      .orderBy(desc(at), desc(id))
      .limit(limit);
  }

  async deleteBefore(time: Date): Promise<void> {
    await this.database.delete(shelfToolAccessGiven).where(lt(shelfToolAccessGiven.at, time));
  }
}
