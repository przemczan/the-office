/** A file's media type and whether it is a text file. */
export interface FileKind {
  readonly mediaType: string;
  readonly text: boolean;
}

/**
 * A file's kind and text, judged as an Attachment's are, by the same test (spec §2.17, "Folders and
 * files"). A port rather than Work's code, which Files never imports: the composition root binds it
 * to Work's `FileJudgements`.
 */
export abstract class FileKinds {
  /**
   * Judges a file by its name and its first bytes, `whole` when they are all of it; a multi-byte
   * character cut at the end of a part doesn't make it binary.
   */
  abstract judge(name: string, firstBytes: Uint8Array, whole: boolean): FileKind;
}
