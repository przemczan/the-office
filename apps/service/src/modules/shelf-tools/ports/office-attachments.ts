import type {
  AttachmentHome,
  AttachmentLine,
  ZipFileLine,
} from "../domain/thread-and-attachment-read.js";

export interface OwnedAttachment extends AttachmentLine {
  readonly owner: AttachmentHome;
}

/**
 * The Attachments of Tasks, Ideas and Initiatives. An image sent in a chat is an unknown one here.
 * What can't be opened, a link among it, is `ToolCallRefused` with why.
 */
export abstract class OfficeAttachments {
  /** In the order they were added. */
  abstract of(owner: AttachmentHome): Promise<readonly AttachmentLine[]>;
  /** Undefined for an unknown one. */
  abstract find(id: string): Promise<OwnedAttachment | undefined>;
  /** `length` characters at most, from `from` on, as an Agent reads them; undefined when it has no text. */
  abstract text(
    id: string,
    zipFile: string | undefined,
    from: number,
    length: number,
  ): Promise<{ readonly text: string; readonly next: number | null } | undefined>;
  /** Undefined for what is no zip. */
  abstract zipFiles(id: string): Promise<readonly ZipFileLine[] | undefined>;
  abstract bytes(id: string): Promise<Uint8Array>;
}
