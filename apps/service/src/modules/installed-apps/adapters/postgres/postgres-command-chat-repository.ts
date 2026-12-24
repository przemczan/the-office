import { Inject, Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { CommandChatRepository } from "../../ports/command-chats.js";
import { installedAppCommandChats } from "./installed-apps.schema.js";

@Injectable()
export class PostgresCommandChatRepository extends CommandChatRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async add(chat: { readonly threadId: string; readonly installedAppId: string }): Promise<void> {
    await this.database.insert(installedAppCommandChats).values(chat);
  }

  async appOf(threadId: string): Promise<string | undefined> {
    const [row] = await this.database
      .select({ installedAppId: installedAppCommandChats.installedAppId })
      .from(installedAppCommandChats)
      .where(eq(installedAppCommandChats.threadId, threadId));
    return row?.installedAppId;
  }
}
