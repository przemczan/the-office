import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq, lte } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { FilesSpaceUpload, UploadOnClash } from "../../domain/upload.js";
import type { WriteToken } from "../../ports/files-space-storage.js";
import { FilesSpaceUploadRepository } from "../../ports/files-space-upload-repository.js";
import { filesSpaceUploads } from "./files.schema.js";

/** The unfinished uploads, a row each in `files_space_uploads`. */
@Injectable()
export class PostgresFilesSpaceUploads extends FilesSpaceUploadRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async add(upload: FilesSpaceUpload): Promise<void> {
    await this.database.insert(filesSpaceUploads).values({
      id: upload.id,
      filesSpaceId: upload.filesSpaceId,
      targetPath: upload.path,
      size: upload.size,
      partsReceived: upload.partsReceived,
      writeToken: upload.writeToken,
      onClash: upload.onClash,
      startedBy: upload.startedBy,
      startedAt: upload.startedAt,
      expiresAt: upload.expiresAt,
    });
  }

  async get(filesSpaceId: string, id: string): Promise<FilesSpaceUpload | undefined> {
    const [row] = await this.database
      .select()
      .from(filesSpaceUploads)
      .where(and(eq(filesSpaceUploads.id, id), eq(filesSpaceUploads.filesSpaceId, filesSpaceId)));
    return row === undefined ? undefined : toUpload(row);
  }

  async partsReceived(id: string, partsReceived: number, writeToken: WriteToken): Promise<void> {
    await this.database
      .update(filesSpaceUploads)
      .set({ partsReceived, writeToken })
      .where(eq(filesSpaceUploads.id, id));
  }

  async remove(id: string): Promise<void> {
    await this.database.delete(filesSpaceUploads).where(eq(filesSpaceUploads.id, id));
  }

  async ofFilesSpace(filesSpaceId: string): Promise<readonly FilesSpaceUpload[]> {
    const rows = await this.database
      .select()
      .from(filesSpaceUploads)
      .where(eq(filesSpaceUploads.filesSpaceId, filesSpaceId))
      .orderBy(asc(filesSpaceUploads.startedAt));
    return rows.map(toUpload);
  }

  async expiredBy(at: Date): Promise<readonly FilesSpaceUpload[]> {
    const rows = await this.database
      .select()
      .from(filesSpaceUploads)
      .where(lte(filesSpaceUploads.expiresAt, at))
      .orderBy(asc(filesSpaceUploads.expiresAt));
    return rows.map(toUpload);
  }
}

function toUpload(row: typeof filesSpaceUploads.$inferSelect): FilesSpaceUpload {
  return {
    id: row.id,
    filesSpaceId: row.filesSpaceId,
    path: row.targetPath,
    size: row.size,
    partsReceived: row.partsReceived,
    writeToken: row.writeToken,
    // A begin never keeps Skip, which uploads nothing.
    onClash: row.onClash as UploadOnClash,
    startedBy: row.startedBy,
    startedAt: row.startedAt,
    expiresAt: row.expiresAt,
  };
}
