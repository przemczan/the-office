import { Inject, Injectable } from "@nestjs/common";
import { and, count, desc, eq, gte, lt, or } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { RecordPlace } from "../../domain/tool-create.js";
import type { ToolNotificationEntry } from "../../domain/tool-notification.js";
import { ToolNotificationsRepository } from "../../ports/tool-notifications-repository.js";
import { shelfToolNotifications, shelfTools } from "./shelf-tools.schema.js";

@Injectable()
export class PostgresToolNotificationsRepository extends ToolNotificationsRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  addWithin(
    { most, since }: { readonly most: number; readonly since: Date },
    notification: ToolNotificationEntry,
  ): Promise<boolean> {
    return this.database.transaction(async (transaction) => {
      // Under the tool's row lock, so two sent at once never pass the limit together.
      const [tool] = await transaction
        .select({ id: shelfTools.id })
        .from(shelfTools)
        .where(eq(shelfTools.id, notification.toolId))
        .for("update");
      if (!tool) return false;
      const [counted] = await transaction
        .select({ sent: count() })
        .from(shelfToolNotifications)
        .where(
          and(
            eq(shelfToolNotifications.toolId, notification.toolId),
            gte(shelfToolNotifications.at, since),
          ),
        );
      if ((counted?.sent ?? 0) >= most) return false;
      await transaction.insert(shelfToolNotifications).values(notification);
      return true;
    });
  }

  newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly ToolNotificationEntry[]> {
    const { at, id } = shelfToolNotifications;
    return this.database
      .select()
      .from(shelfToolNotifications)
      .where(
        and(
          eq(shelfToolNotifications.toolId, toolId),
          after && or(lt(at, after.at), and(eq(at, after.at), lt(id, after.id))),
        ),
      )
      .orderBy(desc(at), desc(id))
      .limit(limit);
  }

  async deleteBefore(time: Date): Promise<void> {
    await this.database.delete(shelfToolNotifications).where(lt(shelfToolNotifications.at, time));
  }
}
