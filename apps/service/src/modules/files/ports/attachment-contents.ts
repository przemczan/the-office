import type { Readable } from "node:stream";

/**
 * A file Attachment's file as Save to a Files space reads it (spec §2.1.2, "Save to a Files space"),
 * or why there is none: no Attachment of that id, or one that holds no file, such as a link.
 */
export type AttachmentFileFound =
  | {
      readonly found: "file";
      readonly name: string;
      readonly mediaType: string;
      /** In bytes. */
      readonly size: number;
      /** The file's bytes, streamed. */
      open(): Promise<Readable>;
    }
  | { readonly found: "none" | "not-a-file"; readonly words: string };

/**
 * The Attachments' files, which Work keeps (spec §5.3, "Files is reached through ports of the
 * reader's own"): Files never imports Work, so the composition root binds this to Work's
 * `AttachmentContentsOfWork`.
 */
export abstract class AttachmentContents {
  abstract fileOf(attachmentId: string): Promise<AttachmentFileFound>;
}
