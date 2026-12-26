import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, isNotNull, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { FolderLeftover, ToolFolder } from "../../domain/tool-folder.js";
import { ToolFolderRepository, type FolderOfTool } from "../../ports/tool-folder-repository.js";
import { shelfToolFolderLeftovers, shelfToolFolders, shelfTools } from "./shelf-tools.schema.js";
import { toolOf } from "./tool-rows.js";

type FolderRow = typeof shelfToolFolders.$inferSelect;

@Injectable()
export class PostgresToolFolderRepository extends ToolFolderRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async all(): Promise<readonly FolderOfTool[]> {
    const rows = await this.database
      .select({ tool: shelfTools, folder: shelfToolFolders })
      .from(shelfToolFolders)
      .innerJoin(shelfTools, eq(shelfTools.id, shelfToolFolders.toolId))
      .orderBy(asc(sql`lower(${shelfTools.name})`), asc(shelfTools.id));
    return rows.map(({ tool, folder }) => ({ tool: toolOf(tool), folder: folderOf(folder) }));
  }

  async find(toolId: string): Promise<ToolFolder | undefined> {
    const [row] = await this.database
      .select()
      .from(shelfToolFolders)
      .where(eq(shelfToolFolders.toolId, toolId));
    return row && folderOf(row);
  }

  async save({ move, ...folder }: ToolFolder): Promise<void> {
    const row = { ...folder, ...moveColumns(move) };
    await this.database
      .insert(shelfToolFolders)
      .values(row)
      .onConflictDoUpdate({ target: shelfToolFolders.toolId, set: row });
  }

  async change(
    { toolId, folderId }: Pick<ToolFolder, "toolId" | "folderId">,
    { move, ...columns }: Partial<Pick<ToolFolder, "filesSpaceId" | "namedAfter" | "move">>,
  ): Promise<void> {
    await this.database
      .update(shelfToolFolders)
      .set({ ...columns, ...(move !== undefined && moveColumns(move)) })
      .where(and(eq(shelfToolFolders.toolId, toolId), eq(shelfToolFolders.folderId, folderId)));
  }

  async startMove(toolIds: readonly string[]): Promise<void> {
    await this.database
      .update(shelfToolFolders)
      .set({ moveState: "waiting", moveWhy: null, moveLanding: null })
      .where(inArray(shelfToolFolders.toolId, [...toolIds]));
  }

  async leaveWaiting(why: string): Promise<void> {
    await this.database
      .update(shelfToolFolders)
      .set({ moveState: "left", moveWhy: why })
      .where(eq(shelfToolFolders.moveState, "waiting"));
  }

  async clearMoveIfDone(): Promise<void> {
    const open = alias(shelfToolFolders, "open");
    await this.database
      .update(shelfToolFolders)
      .set(moveColumns(null))
      .where(
        and(
          isNotNull(shelfToolFolders.moveState),
          notExists(
            this.database
              .select({ one: sql`1` })
              .from(open)
              .where(inArray(open.moveState, ["waiting", "moving", "left"])),
          ),
        ),
      );
  }

  async forgetFilesSpace(filesSpaceId: string): Promise<void> {
    await this.database.transaction(async (transaction) => {
      await transaction
        .delete(shelfToolFolders)
        .where(eq(shelfToolFolders.filesSpaceId, filesSpaceId));
      await transaction
        .delete(shelfToolFolderLeftovers)
        .where(eq(shelfToolFolderLeftovers.filesSpaceId, filesSpaceId));
    });
  }

  leftovers(): Promise<readonly FolderLeftover[]> {
    return this.database
      .select()
      .from(shelfToolFolderLeftovers)
      .orderBy(asc(shelfToolFolderLeftovers.at), asc(shelfToolFolderLeftovers.id));
  }

  async keepLeftover(leftover: FolderLeftover): Promise<void> {
    await this.database
      .insert(shelfToolFolderLeftovers)
      .values(leftover)
      .onConflictDoUpdate({
        target: shelfToolFolderLeftovers.id,
        set: { error: leftover.error },
      });
  }

  async deleteLeftover(id: string): Promise<void> {
    await this.database.delete(shelfToolFolderLeftovers).where(eq(shelfToolFolderLeftovers.id, id));
  }
}

function folderOf({ moveState, moveWhy, moveLanding, ...folder }: FolderRow): ToolFolder {
  return {
    ...folder,
    move: moveState && { state: moveState, why: moveWhy, landing: moveLanding },
  };
}

function moveColumns(
  move: ToolFolder["move"],
): Pick<FolderRow, "moveState" | "moveWhy" | "moveLanding"> {
  return {
    moveState: move?.state ?? null,
    moveWhy: move?.why ?? null,
    moveLanding: move?.landing ?? null,
  };
}
