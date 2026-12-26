import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { FilesSpaceWorkChange } from "../../domain/files-space-links.js";
import type { ChangedWork, KeptFilesSpaceChanges } from "../../domain/files-space-work-changes.js";
import { FilesSpaceWorkChangeRepository } from "../../ports/files-space-work-change-repository.js";
import { filesSpaceChanges } from "./files-space-links.schema.js";
import { authorOf } from "./author-rows.js";
import { canBeRowId } from "./work-rows.js";

/** The changes on the work's History in `files_space_changes`. */
@Injectable()
export class PostgresFilesSpaceWorkChanges extends FilesSpaceWorkChangeRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async ofStageRun(
    work: ChangedWork,
    stageRunId: string,
  ): Promise<KeptFilesSpaceChanges | undefined> {
    if (!canBeRowId(work.id) || !canBeRowId(stageRunId)) return undefined;
    const [row] = await this.database
      .select()
      .from(filesSpaceChanges)
      .where(and(ofWork(work), eq(filesSpaceChanges.stageRunId, stageRunId)))
      .orderBy(asc(filesSpaceChanges.id))
      .limit(1);
    return row && toEntry(row);
  }

  async latestOfThread(
    work: ChangedWork,
    threadId: string,
  ): Promise<KeptFilesSpaceChanges | undefined> {
    if (!canBeRowId(work.id) || !canBeRowId(threadId)) return undefined;
    const [row] = await this.database
      .select()
      .from(filesSpaceChanges)
      .where(
        and(
          ofWork(work),
          eq(filesSpaceChanges.threadId, threadId),
          isNull(filesSpaceChanges.stageRunId),
        ),
      )
      .orderBy(desc(filesSpaceChanges.id))
      .limit(1);
    return row && toEntry(row);
  }

  async add({
    work,
    stageRunId,
    threadId,
    changes,
    madeBy,
    at,
  }: Omit<KeptFilesSpaceChanges, "id">): Promise<void> {
    await this.database.insert(filesSpaceChanges).values({
      recordKind: work.kind,
      recordId: work.id,
      stageRunId: stageRunId !== undefined && canBeRowId(stageRunId) ? stageRunId : null,
      threadId: threadId !== undefined && canBeRowId(threadId) ? threadId : null,
      changes: [...changes],
      madeBy,
      at,
    });
  }

  async saveChanges(id: number, changes: readonly FilesSpaceWorkChange[]): Promise<void> {
    await this.database
      .update(filesSpaceChanges)
      .set({ changes: [...changes] })
      .where(eq(filesSpaceChanges.id, id));
  }

  async of(work: ChangedWork): Promise<readonly KeptFilesSpaceChanges[]> {
    if (!canBeRowId(work.id)) return [];
    const rows = await this.database
      .select()
      .from(filesSpaceChanges)
      .where(ofWork(work))
      .orderBy(asc(filesSpaceChanges.at), asc(filesSpaceChanges.id));
    return rows.map(toEntry);
  }
}

function ofWork({ kind, id }: ChangedWork) {
  return and(eq(filesSpaceChanges.recordKind, kind), eq(filesSpaceChanges.recordId, id));
}

function toEntry(row: typeof filesSpaceChanges.$inferSelect): KeptFilesSpaceChanges {
  return {
    id: row.id,
    work: { kind: row.recordKind, id: row.recordId },
    stageRunId: row.stageRunId ?? undefined,
    threadId: row.threadId ?? undefined,
    changes: row.changes,
    madeBy: authorOf(row.madeBy),
    at: row.at,
  };
}
