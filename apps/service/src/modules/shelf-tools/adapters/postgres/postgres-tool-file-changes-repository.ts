import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, gt, lt, or, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { NO_FILE_CHANGES } from "../../domain/background-run.js";
import type { RecordPlace } from "../../domain/tool-create.js";
import type { ToolFileChange, ToolFilesEntry } from "../../domain/tool-folder.js";
import { ToolFileChangesRepository } from "../../ports/tool-file-changes-repository.js";
import { shelfToolFileChanges, shelfTools } from "./shelf-tools.schema.js";

@Injectable()
export class PostgresToolFileChangesRepository extends ToolFileChangesRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  count(changed: ToolFileChange, joinedSince: Date): Promise<boolean> {
    const { toolId, version, openedBy, at, change } = changed;
    return this.database.transaction(async (transaction) => {
      // Under the tool's row lock, so two changes at once are both counted, in one entry.
      const [tool] = await transaction
        .select({ id: shelfTools.id })
        .from(shelfTools)
        .where(eq(shelfTools.id, toolId))
        .for("update");
      if (!tool) return false;
      const [last] = await transaction
        .select({ id: shelfToolFileChanges.id, files: shelfToolFileChanges.files })
        .from(shelfToolFileChanges)
        .where(
          and(
            eq(shelfToolFileChanges.toolId, toolId),
            eq(shelfToolFileChanges.version, version),
            sql`${shelfToolFileChanges.openedBy} ->> 'userId' = ${openedBy.userId}`,
            gt(shelfToolFileChanges.at, joinedSince),
          ),
        )
        .orderBy(desc(shelfToolFileChanges.at))
        .limit(1);
      const before = last?.files ?? NO_FILE_CHANGES;
      const files = { ...before, [change]: before[change] + 1 };
      if (last) {
        await transaction
          .update(shelfToolFileChanges)
          .set({ openedBy, at, files })
          .where(eq(shelfToolFileChanges.id, last.id));
        return false;
      }
      await transaction
        .insert(shelfToolFileChanges)
        .values({ id: randomUUID(), toolId, version, openedBy, at, firstAt: at, files });
      return true;
    });
  }

  newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly ToolFilesEntry[]> {
    const { at, id } = shelfToolFileChanges;
    return this.database
      .select()
      .from(shelfToolFileChanges)
      .where(
        and(
          eq(shelfToolFileChanges.toolId, toolId),
          after && or(lt(at, after.at), and(eq(at, after.at), lt(id, after.id))),
        ),
      )
      .orderBy(desc(at), desc(id))
      .limit(limit);
  }

  async deleteBefore(time: Date): Promise<void> {
    await this.database.delete(shelfToolFileChanges).where(lt(shelfToolFileChanges.at, time));
  }
}
