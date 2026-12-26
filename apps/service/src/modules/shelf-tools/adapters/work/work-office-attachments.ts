import { Injectable } from "@nestjs/common";
import {
  AttachmentReadings,
  AttachmentRefused,
  type RecordWithAttachments,
} from "../../../work/index.js";
import type { AttachmentHome } from "../../domain/thread-and-attachment-read.js";
import { ToolCallRefused } from "../../domain/tool-call.js";
import { OfficeAttachments, type OwnedAttachment } from "../../ports/office-attachments.js";

@Injectable()
export class WorkOfficeAttachments extends OfficeAttachments {
  constructor(private readonly readings: AttachmentReadings) {
    super();
  }

  of(owner: AttachmentHome) {
    return this.readings.listOf(recordOf(owner));
  }

  async find(id: string): Promise<OwnedAttachment | undefined> {
    const attachment = await this.readings.find(id);
    return attachment && { ...attachment, owner: homeOf(attachment.owner) };
  }

  text(id: string, zipFile: string | undefined, from: number, length: number) {
    return opened(this.readings.text(id, zipFile, from, length));
  }

  zipFiles(id: string) {
    return opened(this.readings.zipFiles(id));
  }

  bytes(id: string) {
    return opened(this.readings.bytes(id));
  }
}

function recordOf({ kind, id }: AttachmentHome): RecordWithAttachments {
  switch (kind) {
    case "task":
      return { kind, taskId: id };
    case "idea":
      return { kind, ideaId: id };
    case "initiative":
      return { kind, initiativeId: id };
  }
}

function homeOf(owner: RecordWithAttachments): AttachmentHome {
  switch (owner.kind) {
    case "task":
      return { kind: owner.kind, id: owner.taskId };
    case "idea":
      return { kind: owner.kind, id: owner.ideaId };
    case "initiative":
      return { kind: owner.kind, id: owner.initiativeId };
  }
}

async function opened<Read>(reading: Promise<Read>): Promise<Read> {
  try {
    return await reading;
  } catch (error) {
    if (error instanceof AttachmentRefused) {
      throw new ToolCallRefused("not-available", error.message);
    }
    throw error;
  }
}
