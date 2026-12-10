import type { Readable } from "node:stream";
import { Injectable } from "@nestjs/common";
import { AttachmentFiles } from "../ports/attachment-files.js";
import { AttachmentRepository } from "../ports/attachment-repository.js";

/** A file Attachment's file, or why there is none: no such Attachment, or one holding no file. */
export type AttachmentFileFound =
  | {
      readonly found: "file";
      readonly name: string;
      readonly mediaType: string;
      /** In bytes. */
      readonly size: number;
      open(): Promise<Readable>;
    }
  | { readonly found: "none" | "not-a-file"; readonly words: string };

/**
 * The Attachments' files as Files reads them for Save to a Files space (spec §2.1.2, "Save to a
 * Files space"): Work and Files never import each other, so the composition root binds Files'
 * `AttachmentContents` port to this. Reading changes nothing of the Attachment.
 */
@Injectable()
export class AttachmentContentsOfWork {
  constructor(
    private readonly attachments: AttachmentRepository,
    private readonly files: AttachmentFiles,
  ) {}

  async fileOf(attachmentId: string): Promise<AttachmentFileFound> {
    const attachment = await this.attachments.find(attachmentId);
    if (attachment === undefined) {
      return { found: "none", words: `There is no Attachment "${attachmentId}".` };
    }
    if (attachment.kind === "link") {
      return {
        found: "not-a-file",
        words: `${attachment.name} is a link, not a file: only a file Attachment is saved to a Files space.`,
      };
    }
    return {
      found: "file",
      name: attachment.name,
      mediaType: attachment.mediaType,
      size: attachment.size,
      open: () => this.files.open(attachment.id),
    };
  }
}
