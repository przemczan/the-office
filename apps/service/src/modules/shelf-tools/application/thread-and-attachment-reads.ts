import { Injectable } from "@nestjs/common";
import { areAllInRow, type RowProjects } from "../domain/row-projects.js";
import {
  ATTACHMENT_FILE_BYTES,
  ATTACHMENT_TEXT_LENGTH,
  MESSAGES_A_PAGE,
  type AttachmentHome,
  type AttachmentLine,
  type ThreadLine,
  type ThreadOrAttachmentAnswer,
  type ThreadOrAttachmentRead,
} from "../domain/thread-and-attachment-read.js";
import { ToolCallRefused } from "../domain/tool-call.js";
import { OfficeAttachments, type OwnedAttachment } from "../ports/office-attachments.js";
import { OfficeWork } from "../ports/office-records.js";
import { OfficeThreads } from "../ports/office-threads.js";

type ReadOf<Name extends ThreadOrAttachmentRead["call"]> = Extract<
  ThreadOrAttachmentRead,
  { readonly call: Name }
>;

/**
 * What a tool reads of Threads and Attachments (spec §2.19.1, "Threads and Attachments"), the fields
 * the contract names and no others. One whose record isn't wholly in the Projects picked for the
 * row, `picked`, answers as an unknown one does. Whether the tool may read at all is checked
 * before, by `ToolCalls`.
 */
@Injectable()
export class ThreadAndAttachmentReads {
  constructor(
    private readonly work: OfficeWork,
    private readonly threads: OfficeThreads,
    private readonly attachments: OfficeAttachments,
  ) {}

  async answer(
    asked: ThreadOrAttachmentRead,
    picked: RowProjects,
  ): Promise<ThreadOrAttachmentAnswer> {
    switch (asked.call) {
      case "threads.list": {
        const seen = await this.isSeen(asked.of, picked);
        return { threads: seen ? (await this.threads.on(asked.of)).map(threadLine) : null };
      }
      case "threads.messages":
        return this.messages(asked, picked);
      case "attachments.list": {
        const seen = await this.isSeen(asked.of, picked);
        return {
          attachments: seen ? (await this.attachments.of(asked.of)).map(attachmentLine) : null,
        };
      }
      case "attachments.zip-files": {
        const file = await this.seenFile(asked.id, picked);
        return { files: file ? await this.zipFiles(file.id) : null };
      }
      case "attachments.text":
        return this.text(asked, picked);
      case "attachments.file":
        return { file: await this.file(asked, picked) };
    }
  }

  private async messages(
    { thread, after }: ReadOf<"threads.messages">,
    picked: RowProjects,
  ): Promise<ThreadOrAttachmentAnswer> {
    const home = await this.threads.homeOf(thread);
    const read =
      home && (await this.isSeen(home, picked))
        ? await this.threads.messagesOf(thread, after, MESSAGES_A_PAGE)
        : undefined;
    if (!read) return { messages: null, next: null };
    const messages = read.messages.map(({ id, at, writtenBy, text }) => ({
      id,
      at,
      writtenBy,
      text,
    }));
    return { messages, next: read.more ? (messages.at(-1)?.id ?? null) : null };
  }

  private async zipFiles(id: string) {
    const files = await this.attachments.zipFiles(id);
    return files?.map(({ path, size }) => ({ path, size })) ?? null;
  }

  private async text(
    { id, zipFile, from }: ReadOf<"attachments.text">,
    picked: RowProjects,
  ): Promise<ThreadOrAttachmentAnswer> {
    const file = await this.seenFile(id, picked);
    const read = file && (await this.attachments.text(id, zipFile, from, ATTACHMENT_TEXT_LENGTH));
    return read ? { text: read.text, next: read.next } : { text: null, next: null };
  }

  private async file({ id }: ReadOf<"attachments.file">, picked: RowProjects) {
    const file = await this.seenFile(id, picked);
    if (!file) return null;
    if ((file.size ?? 0) > ATTACHMENT_FILE_BYTES) {
      throw new ToolCallRefused(
        "limit",
        `A tool reads an Attachment's file of at most ${ATTACHMENT_FILE_BYTES / 1024 / 1024} MB.`,
      );
    }
    const bytes = await this.attachments.bytes(id);
    return { bytes, size: bytes.length };
  }

  /** Undefined for a link too: what it leads to isn't The Office's, or is a Files space's own to give. */
  private async seenFile(id: string, picked: RowProjects): Promise<OwnedAttachment | undefined> {
    const attachment = await this.attachments.find(id);
    if (!attachment || attachment.kind === "link" || attachment.kind === "files-space-link") {
      return undefined;
    }
    return (await this.isSeen(attachment.owner, picked)) ? attachment : undefined;
  }

  private async isSeen(home: AttachmentHome, picked: RowProjects): Promise<boolean> {
    const projects = await this.projectsOf(home);
    return projects !== undefined && areAllInRow(picked, projects);
  }

  /** Undefined for a record The Office doesn't know, or keeps off the board. */
  private async projectsOf({ kind, id }: AttachmentHome): Promise<readonly string[] | undefined> {
    switch (kind) {
      case "task": {
        const task = await this.work.task(id);
        return task && [task.projectId];
      }
      case "idea": {
        const idea = (await this.work.ideas()).find((each) => each.id === id);
        return idea && (idea.projectId === null ? [] : [idea.projectId]);
      }
      case "initiative": {
        const initiative = (await this.work.initiatives()).find((each) => each.id === id);
        return initiative?.tasks.map(({ projectId }) => projectId);
      }
    }
  }
}

function threadLine({ id, kind, title, person, startedAt }: ThreadLine): ThreadLine {
  return { id, kind, title, person, startedAt };
}

function attachmentLine(attachment: AttachmentLine): AttachmentLine {
  const { id, kind, name, mediaType, size, address, addedAt } = attachment;
  return { id, kind, name, mediaType, size, address, addedAt };
}
