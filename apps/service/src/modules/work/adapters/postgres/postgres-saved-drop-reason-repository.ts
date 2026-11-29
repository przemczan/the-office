import { Inject, Injectable } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { SavedDropReason } from "../../domain/saved-drop-reason.js";
import { SavedDropReasonRepository } from "../../ports/saved-drop-reason-repository.js";
import { savedDropReasons } from "./saved-drop-reasons.schema.js";

@Injectable()
export class PostgresSavedDropReasonRepository extends SavedDropReasonRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async add(reason: SavedDropReason): Promise<void> {
    await this.database.insert(savedDropReasons).values(reason);
  }

  async list(): Promise<readonly SavedDropReason[]> {
    return this.database.select().from(savedDropReasons);
  }

  async rename(id: string, words: string): Promise<boolean> {
    const changed = await this.database
      .update(savedDropReasons)
      .set({ words })
      .where(eq(savedDropReasons.id, id))
      .returning({ id: savedDropReasons.id });
    return changed.length > 0;
  }

  async remove(id: string): Promise<boolean> {
    const removed = await this.database
      .delete(savedDropReasons)
      .where(eq(savedDropReasons.id, id))
      .returning({ id: savedDropReasons.id });
    return removed.length > 0;
  }

  async markUsed(words: string, at: Date): Promise<SavedDropReason | undefined> {
    const [used] = await this.database
      .update(savedDropReasons)
      .set({ lastUsedAt: at })
      .where(sql`lower(${savedDropReasons.words}) = lower(${words})`)
      .returning();
    return used;
  }
}
