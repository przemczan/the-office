import type { Readable } from "node:stream";
import { Injectable } from "@nestjs/common";
import type { MadeBy } from "../domain/files-space-events.js";
import type { OnClash } from "../domain/files-space-records.js";
import {
  FilesSpaceNameTaken,
  FilesSpaceNotFound,
  FilesSpaceRefused,
} from "../domain/files-space-refused.js";
import { UPLOAD_PART_BYTES } from "../domain/upload.js";
import { AttachmentContents } from "../ports/attachment-contents.js";
import type { IndexedEntry } from "../ports/files-space-index-repository.js";
import { FilesSpaceUploads } from "./files-space-uploads.js";

/** A file Attachment saved into a folder of a Files space, by its id (null for the root). */
export interface AttachmentToSave {
  readonly attachmentId: string;
  readonly filesSpaceId: string;
  readonly folderId: string | null;
  readonly onClash: OnClash;
}

/**
 * Save to a Files space (spec §2.1.2, "Save to a Files space"): a file Attachment's file copied into
 * a folder under the Attachment's name, as an upload there would be, so the Upload size limit, a
 * name already there, a full storage and History are the upload's. The Attachment stays as it is.
 */
@Injectable()
export class FilesSpaceAttachmentSaves {
  constructor(
    private readonly attachments: AttachmentContents,
    private readonly uploads: FilesSpaceUploads,
  ) {}

  /** The file saved, or null when skipped onto a name already there. */
  async save(given: AttachmentToSave, madeBy: MadeBy): Promise<IndexedEntry | null> {
    const file = await this.attachments.fileOf(given.attachmentId);
    if (file.found !== "file") {
      throw file.found === "none"
        ? new FilesSpaceNotFound(file.words)
        : new FilesSpaceRefused([file.words]);
    }
    const { filesSpaceId, folderId, onClash } = given;
    let upload;
    try {
      upload = await this.uploads.begin(
        {
          filesSpaceId,
          folderId,
          name: file.name,
          size: file.size,
          onClash: onClash === "skip" ? "ask" : onClash,
        },
        madeBy,
      );
    } catch (error) {
      if (onClash === "skip" && error instanceof FilesSpaceNameTaken) return null;
      throw error;
    }
    try {
      let part = 0;
      for await (const content of inParts(await file.open(), file.size, file.name)) {
        part += 1;
        await this.uploads.part({ filesSpaceId, uploadId: upload.id, part, content }, madeBy);
      }
      return await this.uploads.complete(filesSpaceId, upload.id, onClash, madeBy);
    } catch (error) {
      await this.uploads.abort(filesSpaceId, upload.id).catch(() => undefined);
      throw error;
    }
  }
}

/**
 * A file's bytes in the parts of an upload, each but the last `UPLOAD_PART_BYTES` long; refused
 * when the file holds more or fewer bytes than its size said.
 */
export async function* inParts(
  bytes: Readable,
  size: number,
  name: string,
): AsyncGenerator<Uint8Array> {
  const changed = (): FilesSpaceRefused =>
    new FilesSpaceRefused([`${name} changed while it was saved; save it again.`]);
  let held: Buffer[] = [];
  let heldBytes = 0;
  let read = 0;
  for await (const chunk of bytes) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    read += buffer.byteLength;
    if (read > size) throw changed();
    held.push(buffer);
    heldBytes += buffer.byteLength;
    while (heldBytes >= UPLOAD_PART_BYTES) {
      const whole = Buffer.concat(held, heldBytes);
      yield whole.subarray(0, UPLOAD_PART_BYTES);
      held = [whole.subarray(UPLOAD_PART_BYTES)];
      heldBytes -= UPLOAD_PART_BYTES;
    }
  }
  if (read !== size) throw changed();
  if (heldBytes > 0) yield Buffer.concat(held, heldBytes);
}
