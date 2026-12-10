import { randomUUID } from "node:crypto";
import type { Readable } from "node:stream";
import { Injectable, Logger } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import {
  ATTACHMENT_SIZE_LIMIT,
  type Attachment,
  type AttachmentOwner,
} from "../domain/attachment.js";
import { FilesSpaceLinkAdded } from "../domain/attachment-events.js";
import { AttachmentRefused } from "../domain/attachment-refused.js";
import type { Author } from "../domain/author.js";
import type { FilesSpaceAddress } from "../domain/files-space-links.js";
import {
  listedLink,
  mergedAttachments,
  notThereWords,
  sameAddress,
  uniqueAddresses,
  type ListedAttachment,
  type ListedFilesSpaceLink,
} from "../domain/listed-attachments.js";
import {
  FilesSpaceLinkRepository,
  type FilesSpaceLinkOwner,
  type FilesSpaceLinkRecord,
} from "../ports/files-space-link-repository.js";
import { AttachmentService } from "./attachment-service.js";
import { FilesSpaceEntries } from "./files-space-entries.js";

/** The links an Attach added, and those of the files and folders asked for it had already. */
export interface FilesSpaceLinking {
  readonly added: readonly ListedFilesSpaceLink[];
  readonly already: readonly ListedFilesSpaceLink[];
}

const LIMIT_MB = ATTACHMENT_SIZE_LIMIT / 1024 / 1024;

/**
 * Files space links and Attach a copy (spec §2.1.2): an Idea's, an Initiative's and a Task's links,
 * each listed with its state resolved live by Files, in one read per list; copies are ordinary file
 * Attachments kept by `AttachmentService`. A user's removal is `AttachmentService.removeAll`.
 */
@Injectable()
export class FilesSpaceLinkService {
  private readonly logger = new Logger(FilesSpaceLinkService.name);

  constructor(
    private readonly attachments: AttachmentService,
    private readonly links: FilesSpaceLinkRepository,
    private readonly entries: FilesSpaceEntries,
    private readonly events: EventBus,
  ) {}

  /**
   * The owner's Attachments and Files space links together, in the order they were added. Throws
   * the owner's kind's NotFound when it isn't there.
   */
  async listOf(owner: AttachmentOwner): Promise<readonly ListedAttachment[]> {
    const attachments = await this.attachments.listOf(owner);
    if (owner.kind === "thread") return attachments;
    return mergedAttachments(attachments, await this.listed(await this.links.ofOwner(owner)));
  }

  /** The link of that id, with its state now; undefined when no link has it. */
  async find(id: string): Promise<ListedFilesSpaceLink | undefined> {
    const [link] = await this.listed(await this.links.byIds([id]));
    return link;
  }

  /**
   * Links each file or folder to the owner once, all or none: refused, naming each, when one isn't
   * there now; one the owner links already is left as it is.
   */
  async addLinks(
    owner: FilesSpaceLinkOwner,
    addresses: readonly FilesSpaceAddress[],
    addedBy: Author,
  ): Promise<FilesSpaceLinking> {
    const adding = await this.attachments.adding(owner, addedBy);
    const asked = uniqueAddresses(addresses).map(({ filesSpaceId, entryId }) => ({
      filesSpaceId,
      entryId,
    }));
    const [states, existing] = await Promise.all([
      this.entries.statesOf(asked),
      this.links.ofOwner(owner),
    ]);
    const problems = states.flatMap((state) => notThereWords(state) ?? []);
    if (problems.length > 0) throw new AttachmentRefused(problems);
    const added: ListedFilesSpaceLink[] = [];
    const already: ListedFilesSpaceLink[] = [];
    const records: FilesSpaceLinkRecord[] = [];
    asked.forEach((address, index) => {
      const state = states[index];
      if (state === undefined) throw new Error("Files answered fewer states than asked.");
      const linked = existing.find((link) => sameAddress(link, address));
      if (linked) {
        already.push(listedLink(linked, state));
        return;
      }
      // A millisecond apart, so the list keeps them in the order asked.
      const addedAt = new Date(adding.addedAt.getTime() + records.length);
      const record = { id: randomUUID(), owner, ...address, addedBy, addedAt };
      records.push(record);
      added.push(listedLink(record, state));
    });
    await this.links.add(records);
    for (const { id, addedAt } of records) {
      await this.events.publish(new FilesSpaceLinkAdded(id, owner, addedAt));
    }
    return { added, already };
  }

  /**
   * Attaches a copy of each file as a file Attachment (spec §2.1.2, "Attach a copy"), all or none:
   * a folder, a file not there now or one past the Attachment size limit refuses them all before
   * any is read, and the copies kept are removed when a later one fails.
   */
  async addCopies(
    owner: FilesSpaceLinkOwner,
    addresses: readonly FilesSpaceAddress[],
    addedBy: Author,
  ): Promise<readonly Attachment[]> {
    await this.attachments.adding(owner, addedBy);
    const asked = uniqueAddresses(addresses).map(({ filesSpaceId, entryId }) => ({
      filesSpaceId,
      entryId,
    }));
    const states = await this.entries.statesOf(asked);
    const problems = states.flatMap((state) => {
      const notThere = notThereWords(state);
      if (notThere !== undefined) return [notThere];
      if (state.state !== "there") return [];
      if (state.entry.kind === "folder") {
        return [`“${state.entry.name}” is a folder, which has no copy: attach it as a link.`];
      }
      return state.entry.size > ATTACHMENT_SIZE_LIMIT
        ? [`“${state.entry.name}” is larger than the ${LIMIT_MB} MB a file Attachment may be.`]
        : [];
    });
    if (problems.length > 0) throw new AttachmentRefused(problems);
    const copies: Attachment[] = [];
    try {
      for (const address of asked) copies.push(await this.addCopy(owner, address, addedBy));
    } catch (error) {
      for (const { id } of copies) {
        await this.attachments.remove(id).catch((removing: unknown) => {
          this.logger.warn(`Could not remove the copy ${id}: ${String(removing)}`);
        });
      }
      throw error;
    }
    return copies;
  }

  private async addCopy(
    owner: FilesSpaceLinkOwner,
    address: FilesSpaceAddress,
    addedBy: Author,
  ): Promise<Attachment> {
    const copy = await this.entries.copyOf(address).catch((error: unknown) => {
      throw new AttachmentRefused([error instanceof Error ? error.message : String(error)]);
    });
    if (copy.size > ATTACHMENT_SIZE_LIMIT) {
      throw new AttachmentRefused([
        `“${copy.name}” is larger than the ${LIMIT_MB} MB a file Attachment may be.`,
      ]);
    }
    const content = await bytesWithin(await copy.open(), copy.name);
    return this.attachments.addCopy(
      { owner, addedBy, addedAt: new Date() },
      { name: copy.name, mediaType: copy.mediaType, content },
      copy.origin,
    );
  }

  /** Each link with its state, from one read of Files. */
  private async listed(records: readonly FilesSpaceLinkRecord[]): Promise<ListedFilesSpaceLink[]> {
    if (records.length === 0) return [];
    const states = await this.entries.statesOf(
      records.map(({ filesSpaceId, entryId }) => ({ filesSpaceId, entryId })),
    );
    return records.map((record, index) =>
      listedLink(record, states[index] ?? { state: "gone", name: null }),
    );
  }
}

/** The file's bytes, refused once they pass the Attachment size limit. */
async function bytesWithin(content: Readable, name: string): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of content) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
      size += bytes.byteLength;
      if (size > ATTACHMENT_SIZE_LIMIT) {
        throw new AttachmentRefused([
          `“${name}” is larger than the ${LIMIT_MB} MB a file Attachment may be.`,
        ]);
      }
      chunks.push(bytes);
    }
  } finally {
    content.destroy();
  }
  return new Uint8Array(Buffer.concat(chunks));
}
