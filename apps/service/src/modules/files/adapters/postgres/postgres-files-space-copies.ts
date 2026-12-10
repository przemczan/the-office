import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { CopyEnd, CopyToStart, FilesSpaceCopyRecord } from "../../domain/files-space-copy.js";
import type { HistoryEntryToKeep } from "../../domain/history-entry.js";
import type { CredentialField } from "../../domain/files-space-records.js";
import { StorageCredential, type StorageCredentials } from "../../domain/storage-credential.js";
import {
  FilesSpaceCopyRepository,
  type ChangeTagCopied,
} from "../../ports/files-space-copy-repository.js";
import {
  filesSpaceCopies,
  filesSpaceCredentials,
  filesSpaceEntries,
  filesSpaceHistory,
  filesSpaces,
} from "./files.schema.js";

type CopyRow = typeof filesSpaceCopies.$inferSelect;

/** The copies to a new storage in `files_space_copies`, the new place's credentials as `new` rows. */
@Injectable()
export class PostgresFilesSpaceCopies extends FilesSpaceCopyRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async start(copy: CopyToStart, credentials: StorageCredentials): Promise<void> {
    await this.database.transaction(async (transaction) => {
      await transaction
        .delete(filesSpaceCredentials)
        .where(
          and(
            eq(filesSpaceCredentials.filesSpaceId, copy.filesSpaceId),
            eq(filesSpaceCredentials.place, "new"),
          ),
        );
      const rows = credentialRows(copy.filesSpaceId, credentials);
      if (rows.length > 0) await transaction.insert(filesSpaceCredentials).values(rows);
      await transaction.insert(filesSpaceCopies).values({
        id: copy.id,
        filesSpaceId: copy.filesSpaceId,
        toStorage: { storage: copy.to.settings, rootFolder: copy.to.rootFolder },
        state: "copying",
        filesTotal: 0,
        bytesTotal: 0,
        startedBy: copy.startedBy,
        startedAt: copy.startedAt,
      });
    });
  }

  async progressed(
    id: string,
    files: { readonly done: number; readonly total: number },
    bytes: { readonly done: number; readonly total: number },
  ): Promise<void> {
    await this.database
      .update(filesSpaceCopies)
      .set({
        filesDone: files.done,
        filesTotal: files.total,
        bytesDone: bytes.done,
        bytesTotal: bytes.total,
      })
      .where(eq(filesSpaceCopies.id, id));
  }

  async newest(
    filesSpaceIds: readonly string[],
  ): Promise<ReadonlyMap<string, FilesSpaceCopyRecord>> {
    if (filesSpaceIds.length === 0) return new Map();
    const rows = await this.database
      .selectDistinctOn([filesSpaceCopies.filesSpaceId])
      .from(filesSpaceCopies)
      .where(inArray(filesSpaceCopies.filesSpaceId, [...filesSpaceIds]))
      .orderBy(filesSpaceCopies.filesSpaceId, desc(filesSpaceCopies.startedAt));
    return new Map(rows.map((row) => [row.filesSpaceId, copyOf(row)]));
  }

  async running(): Promise<readonly FilesSpaceCopyRecord[]> {
    const rows = await this.database
      .select()
      .from(filesSpaceCopies)
      .where(isNull(filesSpaceCopies.endedAt));
    return rows.map(copyOf);
  }

  async end(id: string, end: CopyEnd): Promise<void> {
    await this.database.transaction(async (transaction) => {
      const [ended] = await transaction
        .update(filesSpaceCopies)
        .set({ state: end.state, error: end.error, endedAt: end.at })
        .where(and(eq(filesSpaceCopies.id, id), isNull(filesSpaceCopies.endedAt)))
        .returning({ filesSpaceId: filesSpaceCopies.filesSpaceId });
      if (ended === undefined) return;
      await transaction
        .delete(filesSpaceCredentials)
        .where(
          and(
            eq(filesSpaceCredentials.filesSpaceId, ended.filesSpaceId),
            eq(filesSpaceCredentials.place, "new"),
          ),
        );
    });
  }

  async switchTo(
    copy: FilesSpaceCopyRecord,
    changeTags: readonly ChangeTagCopied[],
    history: HistoryEntryToKeep,
    at: Date,
  ): Promise<void> {
    const { filesSpaceId } = copy;
    await this.database.transaction(async (transaction) => {
      await transaction
        .update(filesSpaces)
        .set({
          storageKind: copy.to.settings.kind,
          storage: copy.to.settings,
          rootFolder: copy.to.rootFolder,
          unreachableError: null,
          unreachableSince: null,
          lastAnsweredAt: at,
        })
        .where(eq(filesSpaces.id, filesSpaceId));
      await transaction
        .delete(filesSpaceCredentials)
        .where(
          and(
            eq(filesSpaceCredentials.filesSpaceId, filesSpaceId),
            eq(filesSpaceCredentials.place, "current"),
          ),
        );
      await transaction
        .update(filesSpaceCredentials)
        .set({ place: "current" })
        .where(
          and(
            eq(filesSpaceCredentials.filesSpaceId, filesSpaceId),
            eq(filesSpaceCredentials.place, "new"),
          ),
        );
      for (const { entryId, changeTag, modifiedAt } of changeTags) {
        await transaction
          .update(filesSpaceEntries)
          .set({ changeTag, modifiedAt })
          .where(
            and(
              eq(filesSpaceEntries.filesSpaceId, filesSpaceId),
              eq(filesSpaceEntries.id, entryId),
            ),
          );
      }
      await transaction
        .update(filesSpaceCopies)
        .set({ state: "switched", endedAt: at })
        .where(eq(filesSpaceCopies.id, copy.id));
      await transaction.insert(filesSpaceHistory).values({
        filesSpaceId,
        change: history.change,
        entryId: history.entryId,
        path: history.path,
        toPath: history.toPath,
        detail: history.detail,
        madeBy: history.madeBy.author,
        askedBy: history.madeBy.askedBy,
        threadId: history.madeBy.threadId ?? null,
        at: history.at,
      });
    });
  }
}

function credentialRows(filesSpaceId: string, credentials: StorageCredentials) {
  return (Object.entries(credentials) as [CredentialField, StorageCredential | undefined][])
    .filter((entry): entry is [CredentialField, StorageCredential] => entry[1] !== undefined)
    .map(([field, credential]) => ({
      filesSpaceId,
      place: "new" as const,
      field,
      value: credential.reveal(),
    }));
}

function copyOf(row: CopyRow): FilesSpaceCopyRecord {
  return {
    id: row.id,
    filesSpaceId: row.filesSpaceId,
    to: { settings: row.toStorage.storage, rootFolder: row.toStorage.rootFolder },
    state: row.state,
    files: { done: row.filesDone, total: row.filesTotal },
    bytes: { done: row.bytesDone, total: row.bytesTotal },
    error: row.error,
    startedBy: row.startedBy,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
  };
}
