import { Injectable } from "@nestjs/common";
import type { TextPart } from "../../../platform/file-reading/text-part.js";
import type { AttachmentOwner, ZipEntry } from "../domain/attachment.js";
import { linkName } from "../domain/files-space-links.js";
import type { ListedAttachment } from "../domain/listed-attachments.js";
import { AttachmentService } from "./attachment-service.js";
import { FilesSpaceLinkService } from "./files-space-link-service.js";

/** What holds the Attachments read here: never a Thread, whose images are of a chat. */
export type RecordWithAttachments = Exclude<AttachmentOwner, { readonly kind: "thread" }>;

export interface ReadAttachment {
  readonly id: string;
  readonly owner: RecordWithAttachments;
  readonly kind: ListedAttachment["kind"];
  readonly name: string;
  /** A file's alone, as its size in bytes. */
  readonly mediaType: string | null;
  readonly size: number | null;
  /** A link's alone. */
  readonly address: string | null;
  readonly addedAt: Date;
}

/** The name of a linked file or folder whose own isn't known, which doesn't name its Files space. */
const UNNAMED_LINK = "A file or folder of a Files space";

/**
 * The Attachments of Tasks, Ideas and Initiatives as the Tool shelf reads them for a tool (spec
 * 2.19.1, "Threads and Attachments"). A Files space link is read by its name alone.
 */
@Injectable()
export class AttachmentReadings {
  constructor(
    private readonly attachments: AttachmentService,
    private readonly filesSpaceLinks: FilesSpaceLinkService,
  ) {}

  /** In the order they were added. Throws the owner's kind's NotFound when it isn't there. */
  async listOf(owner: RecordWithAttachments): Promise<readonly ReadAttachment[]> {
    return (await this.filesSpaceLinks.listOf(owner)).map((attachment) =>
      readAttachment(attachment, owner),
    );
  }

  /** Undefined for an unknown one, and for an image sent in a chat. */
  async find(id: string): Promise<ReadAttachment | undefined> {
    const [stored] = await this.attachments.findAll([id]);
    const attachment = stored ?? (await this.filesSpaceLinks.find(id));
    if (!attachment || attachment.owner.kind === "thread") return undefined;
    return readAttachment(attachment, attachment.owner);
  }

  /** `AttachmentService.readText`; throws AttachmentRefused for a link, and a file it can't open. */
  text(
    id: string,
    entry: string | undefined,
    from: number,
    count: number,
  ): Promise<TextPart | undefined> {
    return this.attachments.readText(id, entry, from, count);
  }

  /** `AttachmentService.zipFilesOf`, refused as `text` is. */
  zipFiles(id: string): Promise<readonly ZipEntry[] | undefined> {
    return this.attachments.zipFilesOf(id);
  }

  /** The file's bytes, whole; a link is refused. */
  bytes(id: string): Promise<Uint8Array> {
    return this.attachments.contentOf(id);
  }
}

function readAttachment(
  attachment: ListedAttachment,
  owner: RecordWithAttachments,
): ReadAttachment {
  const { id, kind, name, addedAt } = attachment;
  const read = { id, owner, kind, name, addedAt, mediaType: null, size: null, address: null };
  switch (attachment.kind) {
    case "files-space-link":
      return { ...read, name: linkName(attachment.link) ?? UNNAMED_LINK };
    case "link":
      return { ...read, address: attachment.url };
    default:
      return { ...read, mediaType: attachment.mediaType, size: attachment.size };
  }
}
