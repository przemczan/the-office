import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { CredentialShown } from "../../domain/credential-mask.js";
import type { FilesSpace } from "../../domain/files-space.js";
import type { CredentialField, CredentialPlace } from "../../domain/files-space-records.js";
import { StorageCredential, type StorageCredentials } from "../../domain/storage-credential.js";
import {
  FilesSpaceRepository,
  type FilesSpaceRecordChange,
} from "../../ports/files-space-repository.js";
import {
  filesSpaceBin,
  filesSpaceCopies,
  filesSpaceCredentials,
  filesSpaceEntries,
  filesSpaceHistory,
  filesSpaces,
  filesSpaceUploads,
  projectSpaces,
} from "./files.schema.js";

type Row = typeof filesSpaces.$inferSelect;
type Executor = Pick<Database, "select" | "insert" | "update" | "delete">;

@Injectable()
export class PostgresFilesSpaceRepository extends FilesSpaceRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async add(filesSpace: FilesSpace, credentials: StorageCredentials): Promise<void> {
    await this.database.transaction(async (transaction) => {
      await transaction.insert(filesSpaces).values(rowOf(filesSpace));
      await storeCredentials(transaction, filesSpace.id, "current", credentials);
    });
  }

  async get(id: string): Promise<FilesSpace | undefined> {
    return (await this.read(this.database, [id]))[0];
  }

  async list(): Promise<readonly FilesSpace[]> {
    return this.read(this.database, undefined);
  }

  update<Result extends { readonly filesSpace: FilesSpace }>(
    id: string,
    change: FilesSpaceRecordChange<Result>,
  ): Promise<Result | undefined> {
    return this.database.transaction((transaction) => this.changed(transaction, id, change));
  }

  updateWithCredentials<Result extends { readonly filesSpace: FilesSpace }>(
    id: string,
    change: FilesSpaceRecordChange<Result>,
    credentials: StorageCredentials,
  ): Promise<Result | undefined> {
    return this.changedWithCredentials(id, change, credentials, false);
  }

  updateReplacingCredentials<Result extends { readonly filesSpace: FilesSpace }>(
    id: string,
    change: FilesSpaceRecordChange<Result>,
    credentials: StorageCredentials,
  ): Promise<Result | undefined> {
    return this.changedWithCredentials(id, change, credentials, true);
  }

  private changedWithCredentials<Result extends { readonly filesSpace: FilesSpace }>(
    id: string,
    change: FilesSpaceRecordChange<Result>,
    credentials: StorageCredentials,
    replacing: boolean,
  ): Promise<Result | undefined> {
    return this.database.transaction(async (transaction) => {
      const result = await this.changed(transaction, id, change);
      if (result === undefined) return undefined;
      if (replacing) {
        await transaction
          .delete(filesSpaceCredentials)
          .where(
            and(
              eq(filesSpaceCredentials.filesSpaceId, id),
              eq(filesSpaceCredentials.place, "current"),
            ),
          );
      }
      await storeCredentials(transaction, id, "current", credentials);
      // Read again, so the record answered shows the credentials set now.
      const set = await this.credentialsSet(transaction, [id]);
      return { ...result, filesSpace: { ...result.filesSpace, credentialsSet: set.get(id) ?? [] } };
    });
  }

  async remove(id: string): Promise<readonly string[]> {
    return this.database.transaction(async (transaction) => {
      const unset = await transaction
        .delete(projectSpaces)
        .where(eq(projectSpaces.filesSpaceId, id))
        .returning({ projectId: projectSpaces.projectId });
      await transaction.delete(filesSpaceEntries).where(eq(filesSpaceEntries.filesSpaceId, id));
      await transaction.delete(filesSpaceBin).where(eq(filesSpaceBin.filesSpaceId, id));
      await transaction.delete(filesSpaceUploads).where(eq(filesSpaceUploads.filesSpaceId, id));
      await transaction.delete(filesSpaceHistory).where(eq(filesSpaceHistory.filesSpaceId, id));
      await transaction.delete(filesSpaceCopies).where(eq(filesSpaceCopies.filesSpaceId, id));
      await transaction
        .delete(filesSpaceCredentials)
        .where(eq(filesSpaceCredentials.filesSpaceId, id));
      await transaction.delete(filesSpaces).where(eq(filesSpaces.id, id));
      return unset.map(({ projectId }) => projectId);
    });
  }

  async credentials(id: string, place: CredentialPlace): Promise<StorageCredentials> {
    const rows = await this.database
      .select({ field: filesSpaceCredentials.field, value: filesSpaceCredentials.value })
      .from(filesSpaceCredentials)
      .where(
        and(eq(filesSpaceCredentials.filesSpaceId, id), eq(filesSpaceCredentials.place, place)),
      );
    return Object.fromEntries(rows.map(({ field, value }) => [field, StorageCredential.of(value)]));
  }

  async storeCredentials(
    id: string,
    place: CredentialPlace,
    credentials: StorageCredentials,
  ): Promise<void> {
    await storeCredentials(this.database, id, place, credentials);
  }

  async everyCredential(): Promise<readonly CredentialShown[]> {
    const rows = await this.database
      .select({
        filesSpaceName: filesSpaces.name,
        field: filesSpaceCredentials.field,
        value: filesSpaceCredentials.value,
      })
      .from(filesSpaceCredentials)
      .innerJoin(filesSpaces, eq(filesSpaces.id, filesSpaceCredentials.filesSpaceId));
    return rows.flatMap(({ filesSpaceName, field, value }) => {
      const credential = StorageCredential.of(value);
      return credential === undefined ? [] : [{ filesSpaceName, field, credential }];
    });
  }

  /** Applies `change` to the Files space held for the transaction. */
  private async changed<Result extends { readonly filesSpace: FilesSpace }>(
    transaction: Executor,
    id: string,
    change: FilesSpaceRecordChange<Result>,
  ): Promise<Result | undefined> {
    const [row] = await transaction
      .select()
      .from(filesSpaces)
      .where(eq(filesSpaces.id, id))
      .for("update");
    if (row === undefined) return undefined;
    const result = change(await this.withCredentials(transaction, row));
    if (result === undefined) return undefined;
    const { id: _id, ...changed } = rowOf(result.filesSpace);
    await transaction.update(filesSpaces).set(changed).where(eq(filesSpaces.id, id));
    return result;
  }

  /** The Files spaces by these ids, or all of them, by name. */
  private async read(
    executor: Executor,
    ids: readonly string[] | undefined,
  ): Promise<FilesSpace[]> {
    const rows = await executor
      .select()
      .from(filesSpaces)
      .where(ids === undefined ? undefined : inArray(filesSpaces.id, [...ids]))
      .orderBy(asc(filesSpaces.name), asc(filesSpaces.id));
    if (rows.length === 0) return [];
    const set = await this.credentialsSet(
      executor,
      rows.map(({ id }) => id),
    );
    return rows.map((row) => filesSpaceOf(row, set.get(row.id) ?? []));
  }

  private async withCredentials(executor: Executor, row: Row): Promise<FilesSpace> {
    const set = await this.credentialsSet(executor, [row.id]);
    return filesSpaceOf(row, set.get(row.id) ?? []);
  }

  private async credentialsSet(
    executor: Executor,
    ids: readonly string[],
  ): Promise<Map<string, CredentialField[]>> {
    const rows = await executor
      .select({
        filesSpaceId: filesSpaceCredentials.filesSpaceId,
        field: filesSpaceCredentials.field,
      })
      .from(filesSpaceCredentials)
      .where(
        and(
          inArray(filesSpaceCredentials.filesSpaceId, [...ids]),
          eq(filesSpaceCredentials.place, "current"),
        ),
      )
      .orderBy(asc(filesSpaceCredentials.field));
    const set = new Map<string, CredentialField[]>();
    for (const { filesSpaceId, field } of rows) {
      set.set(filesSpaceId, [...(set.get(filesSpaceId) ?? []), field]);
    }
    return set;
  }
}

async function storeCredentials(
  executor: Executor,
  id: string,
  place: CredentialPlace,
  credentials: StorageCredentials,
): Promise<void> {
  const rows = (Object.entries(credentials) as [CredentialField, StorageCredential | undefined][])
    .filter((entry): entry is [CredentialField, StorageCredential] => entry[1] !== undefined)
    .map(([field, credential]) => ({ filesSpaceId: id, place, field, value: credential.reveal() }));
  if (rows.length === 0) return;
  await executor
    .insert(filesSpaceCredentials)
    .values(rows)
    .onConflictDoUpdate({
      target: [
        filesSpaceCredentials.filesSpaceId,
        filesSpaceCredentials.place,
        filesSpaceCredentials.field,
      ],
      set: { value: sql`excluded.value` },
    });
}

function rowOf(filesSpace: FilesSpace): typeof filesSpaces.$inferInsert {
  return {
    id: filesSpace.id,
    name: filesSpace.name,
    storageKind: filesSpace.settings.kind,
    storage: filesSpace.settings,
    rootFolder: filesSpace.rootFolder,
    unreachableError: filesSpace.unreachable?.error ?? null,
    unreachableSince: filesSpace.unreachable?.since ?? null,
    lastAnsweredAt: filesSpace.lastAnsweredAt,
    addedBy: filesSpace.addedBy,
    addedAt: filesSpace.addedAt,
  };
}

function filesSpaceOf(row: Row, credentialsSet: readonly CredentialField[]): FilesSpace {
  return {
    id: row.id,
    name: row.name,
    settings: row.storage,
    rootFolder: row.rootFolder,
    credentialsSet,
    unreachable:
      row.unreachableError !== null && row.unreachableSince !== null
        ? { error: row.unreachableError, since: row.unreachableSince }
        : null,
    lastAnsweredAt: row.lastAnsweredAt,
    addedBy: row.addedBy,
    addedAt: row.addedAt,
  };
}
