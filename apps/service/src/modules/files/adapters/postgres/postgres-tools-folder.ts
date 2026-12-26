import { Inject, Injectable } from "@nestjs/common";
import { and, eq, ne } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { PlacedProjectSpace } from "../../domain/project-space.js";
import type { ToolsFolderSetting } from "../../domain/tools-folder.js";
import { ToolsFolderRepository } from "../../ports/tools-folder-repository.js";
import { filesSpaceEntries, toolsFolder } from "./files.schema.js";
import { lockFolderSettings, placedProjectSpaces } from "./placed-folders.js";

/** The tools' folder in `files_tools_folder`, its one row. */
@Injectable()
export class PostgresToolsFolder extends ToolsFolderRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async current(): Promise<ToolsFolderSetting | undefined> {
    const [row] = await this.database.select().from(toolsFolder);
    if (row === undefined) return undefined;
    const { filesSpaceId, folderEntryId, setBy, setAt } = row;
    return { filesSpaceId, folderEntryId, setBy, setAt };
  }

  async set(
    setting: ToolsFolderSetting,
    judge: (placed: readonly PlacedProjectSpace[]) => void,
  ): Promise<void> {
    await this.database.transaction(async (transaction) => {
      await lockFolderSettings(transaction);
      judge(await placedProjectSpaces(transaction, setting.filesSpaceId));
      const row = { ...setting };
      await transaction
        .insert(toolsFolder)
        .values(row)
        .onConflictDoUpdate({ target: toolsFolder.id, set: row });
    });
  }

  async followFolder(): Promise<void> {
    await this.database
      .update(toolsFolder)
      .set({ filesSpaceId: filesSpaceEntries.filesSpaceId })
      .from(filesSpaceEntries)
      .where(
        and(
          eq(filesSpaceEntries.id, toolsFolder.folderEntryId),
          ne(filesSpaceEntries.filesSpaceId, toolsFolder.filesSpaceId),
        ),
      );
  }
}
