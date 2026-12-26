import { Injectable } from "@nestjs/common";
import { WorkThreadReadings, type WorkHome } from "../../../conversations/index.js";
import type { ThreadHome } from "../../domain/thread-and-attachment-read.js";
import { OfficeThreads } from "../../ports/office-threads.js";

@Injectable()
export class ConversationsOfficeThreads extends OfficeThreads {
  constructor(private readonly readings: WorkThreadReadings) {
    super();
  }

  on({ kind, id }: ThreadHome) {
    return this.readings.threadsOn(
      kind === "task" ? { kind, taskId: id } : { kind, initiativeId: id },
    );
  }

  async homeOf(threadId: string): Promise<ThreadHome | undefined> {
    const home = await this.readings.homeOf(threadId);
    return home && { kind: home.kind, id: idOf(home) };
  }

  messagesOf(threadId: string, after: string | undefined, limit: number) {
    return this.readings.messagesOf(threadId, after, limit);
  }
}

function idOf(home: WorkHome): string {
  return home.kind === "task" ? home.taskId : home.initiativeId;
}
