import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, getTableColumns, gt, lt, or, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { RecordPlace } from "../../domain/tool-create.js";
import type { SecretUse, SecretUseEntry } from "../../domain/tool-secret.js";
import { SecretUsesRepository } from "../../ports/secret-uses-repository.js";
import { shelfToolSecretUses, shelfTools } from "./shelf-tools.schema.js";

@Injectable()
export class PostgresSecretUsesRepository extends SecretUsesRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  count(use: SecretUse, joinedSince: Date): Promise<boolean> {
    const { toolId, name, site, version, openedBy, at } = use;
    return this.database.transaction(async (transaction) => {
      // Under the tool's row lock, so two uses at once are both counted, in one entry.
      const [tool] = await transaction
        .select({ id: shelfTools.id })
        .from(shelfTools)
        .where(eq(shelfTools.id, toolId))
        .for("update");
      if (!tool) return false;
      const [last] = await transaction
        .select({ id: shelfToolSecretUses.id })
        .from(shelfToolSecretUses)
        .where(
          and(
            eq(shelfToolSecretUses.toolId, toolId),
            eq(shelfToolSecretUses.name, name),
            eq(shelfToolSecretUses.site, site),
            eq(shelfToolSecretUses.version, version),
            sql`${shelfToolSecretUses.openedBy} ->> 'userId' = ${openedBy.userId}`,
            gt(shelfToolSecretUses.at, joinedSince),
          ),
        )
        .orderBy(desc(shelfToolSecretUses.at))
        .limit(1);
      if (last) {
        await transaction
          .update(shelfToolSecretUses)
          .set({ openedBy, at, times: sql`${shelfToolSecretUses.times} + 1` })
          .where(eq(shelfToolSecretUses.id, last.id));
        return false;
      }
      await transaction
        .insert(shelfToolSecretUses)
        .values({ id: randomUUID(), toolId, name, site, version, openedBy, at, firstAt: at });
      return true;
    });
  }

  newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly SecretUseEntry[]> {
    const { toolId: ofTool, ...columns } = getTableColumns(shelfToolSecretUses);
    const { at, id } = columns;
    return this.database
      .select(columns)
      .from(shelfToolSecretUses)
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
    await this.database.delete(shelfToolSecretUses).where(lt(shelfToolSecretUses.at, time));
  }
}
