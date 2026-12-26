import { Inject, Injectable } from "@nestjs/common";
import { and, eq, ne } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { PlacedProjectSpace, ProjectSpace } from "../../domain/project-space.js";
import { ProjectSpaceRepository } from "../../ports/project-space-repository.js";
import { filesSpaceEntries, projectSpaces } from "./files.schema.js";
import { lockFolderSettings, placedProjectSpaces, toolsFolderKey } from "./placed-folders.js";

type Row = typeof projectSpaces.$inferSelect;

@Injectable()
export class PostgresProjectSpaces extends ProjectSpaceRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async of(projectId: string): Promise<ProjectSpace | undefined> {
    const [row] = await this.database
      .select()
      .from(projectSpaces)
      .where(eq(projectSpaces.projectId, projectId));
    return row && spaceOf(row);
  }

  async all(): Promise<readonly ProjectSpace[]> {
    return (await this.database.select().from(projectSpaces)).map(spaceOf);
  }

  placedIn(filesSpaceId: string): Promise<readonly PlacedProjectSpace[]> {
    return placedProjectSpaces(this.database, filesSpaceId);
  }

  async set(
    space: ProjectSpace,
    judge: (placed: readonly PlacedProjectSpace[], toolsFolderKey: string | null) => void,
  ): Promise<void> {
    await this.database.transaction(async (transaction) => {
      await lockFolderSettings(transaction);
      judge(
        await placedProjectSpaces(transaction, space.filesSpaceId),
        await toolsFolderKey(transaction, space.filesSpaceId),
      );
      const row = { ...space };
      await transaction
        .insert(projectSpaces)
        .values(row)
        .onConflictDoUpdate({ target: projectSpaces.projectId, set: row });
    });
  }

  async unset(projectId: string): Promise<ProjectSpace | undefined> {
    const [row] = await this.database
      .delete(projectSpaces)
      .where(eq(projectSpaces.projectId, projectId))
      .returning();
    return row && spaceOf(row);
  }

  async followFolders(): Promise<void> {
    await this.database
      .update(projectSpaces)
      .set({ filesSpaceId: filesSpaceEntries.filesSpaceId })
      .from(filesSpaceEntries)
      .where(
        and(
          eq(filesSpaceEntries.id, projectSpaces.folderEntryId),
          ne(filesSpaceEntries.filesSpaceId, projectSpaces.filesSpaceId),
        ),
      );
  }
}

function spaceOf(row: Row): ProjectSpace {
  return {
    projectId: row.projectId,
    filesSpaceId: row.filesSpaceId,
    folderEntryId: row.folderEntryId,
    setBy: row.setBy,
    setAt: row.setAt,
  };
}
