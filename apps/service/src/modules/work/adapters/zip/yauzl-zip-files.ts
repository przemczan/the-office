import { Injectable } from "@nestjs/common";
import {
  zipEntriesOf,
  zipEntryOf,
  ZipUnreadable,
} from "../../../../platform/file-reading/zip-reading.js";
import { AttachmentRefused } from "../../domain/attachment-refused.js";
import type { ZipEntry } from "../../domain/attachment.js";
import { ZipFiles } from "../../ports/zip-files.js";

/** yauzl, through the platform's zip reading, its refusals answered as an Attachment's. */
@Injectable()
export class YauzlZipFiles extends ZipFiles {
  entriesOf(zip: Uint8Array): Promise<readonly ZipEntry[]> {
    return refusedAsAttachment(() => zipEntriesOf(zip));
  }

  contentOf(
    zip: Uint8Array,
    path: string,
    sizeLimit: number,
  ): Promise<{ readonly entry: ZipEntry; readonly content: Uint8Array } | undefined> {
    return refusedAsAttachment(() => zipEntryOf(zip, path, sizeLimit));
  }
}

async function refusedAsAttachment<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof ZipUnreadable) throw new AttachmentRefused([error.message]);
    throw error;
  }
}
