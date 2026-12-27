import { Injectable } from "@nestjs/common";
import { QueueService, ToolStartHolds } from "../../../work/index.js";
import { OfficeQueue, type HoldOfStarts } from "../../ports/office-queue.js";

@Injectable()
export class WorkOfficeQueue extends OfficeQueue {
  constructor(
    private readonly holds: ToolStartHolds,
    private readonly queue: QueueService,
  ) {
    super();
  }

  holdStartsBy(hold: (toolId: string) => Promise<HoldOfStarts | undefined>): void {
    this.holds.register(async (toolId) => {
      const held = await hold(toolId);
      return held && { wait: { reason: held.reason, short: held.short }, until: held.until };
    });
  }

  release(): Promise<void> {
    return this.queue.release();
  }
}
