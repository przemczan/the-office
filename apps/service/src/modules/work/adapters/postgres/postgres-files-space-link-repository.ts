import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { forgettingReads, readKey, readOnce } from "../../../../platform/database/read-scope.js";
import type { FilesSpaceAddress } from "../../domain/files-space-links.js";
import {
  FilesSpaceLinkRepository,
  type FilesSpaceLinkOwner,
  type FilesSpaceLinkRecord,
} from "../../ports/files-space-link-repository.js";
import { filesSpaceLinks } from "./files-space-links.schema.js";
import { authorOf } from "./author-rows.js";
import { canBeRowId, isAnyUuid, type Transaction } from "./work-rows.js";

type FilesSpaceLinkRow = typeof filesSpaceLinks.$inferSelect;

/** Work's `files_space_links`: a link goes with its owner, as the owner's row cascades. */
@Injectable()
export class PostgresFilesSpaceLinkRepository extends FilesSpaceLinkRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async add(links: readonly FilesSpaceLinkRecord[]): Promise<void> {
    if (links.length === 0) return;
    await forgettingReads(() => this.database.insert(filesSpaceLinks).values(links.map(toRow)));
  }

  ofOwner(owner: FilesSpaceLinkOwner): Promise<readonly FilesSpaceLinkRecord[]> {
    return readOnce(readKey("filesSpaceLinks.ofOwner", owner), async () => {
      if (!canBeRowId(ownerId(owner))) return [];
      const rows = await this.database
        .select()
        .from(filesSpaceLinks)
        .where(ownedBy(owner))
        .orderBy(asc(filesSpaceLinks.addedAt), asc(filesSpaceLinks.id));
      return rows.map(toRecord);
    });
  }

  async byIds(ids: readonly string[]): Promise<readonly FilesSpaceLinkRecord[]> {
    const rowIds = ids.filter(canBeRowId);
    if (rowIds.length === 0) return [];
    const rows = await this.database
      .select()
      .from(filesSpaceLinks)
      .where(inArray(filesSpaceLinks.id, rowIds));
    return rows.map(toRecord);
  }

  async userLinksOf(owners: readonly FilesSpaceLinkOwner[]): Promise<readonly FilesSpaceAddress[]> {
    const conditions = owners.filter((owner) => canBeRowId(ownerId(owner))).map(ownedBy);
    if (conditions.length === 0) return [];
    const rows = await this.database
      .selectDistinct({
        filesSpaceId: filesSpaceLinks.filesSpaceId,
        entryId: filesSpaceLinks.entryId,
      })
      .from(filesSpaceLinks)
      .where(and(or(...conditions), sql`${filesSpaceLinks.addedBy}->>'kind' = 'user'`));
    return rows;
  }

  async linking(entryIds: readonly string[]): Promise<readonly FilesSpaceLinkRecord[]> {
    const rowIds = [...new Set(entryIds.filter(canBeRowId))];
    if (rowIds.length === 0) return [];
    const rows = await this.database
      .select()
      .from(filesSpaceLinks)
      .where(isAnyUuid(filesSpaceLinks.entryId, rowIds))
      .orderBy(asc(filesSpaceLinks.addedAt), asc(filesSpaceLinks.id));
    return rows.map(toRecord);
  }
}

/**
 * Moves an Idea's links to what it was shaped into, in the transaction that shapes it
 * (`PostgresIdeaRepository`), so they move with its Attachments, all or none.
 */
export async function moveIdeaLinksIn(
  database: Database | Transaction,
  ideaId: string,
  to: FilesSpaceLinkOwner,
): Promise<void> {
  if (!canBeRowId(ideaId)) return;
  await database
    .update(filesSpaceLinks)
    .set(ownerColumns(to))
    .where(eq(filesSpaceLinks.ideaId, ideaId));
}

function ownerId(owner: FilesSpaceLinkOwner): string {
  switch (owner.kind) {
    case "idea":
      return owner.ideaId;
    case "initiative":
      return owner.initiativeId;
    case "task":
      return owner.taskId;
  }
}

function ownedBy(owner: FilesSpaceLinkOwner): SQL {
  switch (owner.kind) {
    case "idea":
      return eq(filesSpaceLinks.ideaId, owner.ideaId);
    case "initiative":
      return eq(filesSpaceLinks.initiativeId, owner.initiativeId);
    case "task":
      return eq(filesSpaceLinks.taskId, owner.taskId);
  }
}

function ownerColumns(
  owner: FilesSpaceLinkOwner,
): Pick<FilesSpaceLinkRow, "ideaId" | "initiativeId" | "taskId"> {
  return {
    ideaId: owner.kind === "idea" ? owner.ideaId : null,
    initiativeId: owner.kind === "initiative" ? owner.initiativeId : null,
    taskId: owner.kind === "task" ? owner.taskId : null,
  };
}

function toRow(link: FilesSpaceLinkRecord): FilesSpaceLinkRow {
  return {
    id: link.id,
    ...ownerColumns(link.owner),
    filesSpaceId: link.filesSpaceId,
    entryId: link.entryId,
    addedBy: link.addedBy,
    addedAt: link.addedAt,
  };
}

/** The table's check keeps one owner per row. */
function toRecord(row: FilesSpaceLinkRow): FilesSpaceLinkRecord {
  return {
    id: row.id,
    owner: ownerOf(row),
    filesSpaceId: row.filesSpaceId,
    entryId: row.entryId,
    addedBy: authorOf(row.addedBy),
    addedAt: row.addedAt,
  };
}

function ownerOf(row: FilesSpaceLinkRow): FilesSpaceLinkOwner {
  if (row.ideaId !== null) return { kind: "idea", ideaId: row.ideaId };
  if (row.initiativeId !== null) return { kind: "initiative", initiativeId: row.initiativeId };
  if (row.taskId !== null) return { kind: "task", taskId: row.taskId };
  throw new Error(`The Files space link ${row.id} has no owner.`);
}
