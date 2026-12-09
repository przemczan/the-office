import { Injectable } from "@nestjs/common";
import { isText, isTextFile, mediaTypeOf, storedFileKind } from "../domain/attachment.js";

/** A file's media type and whether it is a text file. */
export interface FileJudgement {
  readonly mediaType: string;
  readonly text: boolean;
}

/**
 * Judges a file as an Attachment is judged (spec §2.1.2, "Text files and PDFs"), for a module that
 * keeps files of its own: the Files space judges its files by the same test (spec §2.17, "Folders
 * and files"), through a port of its own the composition root binds to this.
 */
@Injectable()
export class FileJudgements {
  /**
   * A file's media type, by its name, and whether it is a text file, by its name and its first
   * bytes; `whole` when they are all of it, so a multi-byte character cut at the end of a first
   * part doesn't make it binary.
   */
  judge(name: string, firstBytes: Uint8Array, whole: boolean): FileJudgement {
    const mediaType = mediaTypeOf(name);
    const kind = storedFileKind({ name, mediaType });
    return { mediaType, text: isTextFile({ kind, name, mediaType }, isText(firstBytes, whole)) };
  }
}
