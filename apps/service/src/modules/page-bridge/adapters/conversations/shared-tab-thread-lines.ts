import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../../platform/events/event-bus.js";
import { endedLine, sharedLine } from "../../domain/shared-tab.js";
import { SharedTabEnded, SharedTabStarted } from "../../domain/shared-tab-events.js";
import { Threads } from "../../ports/threads.js";

/** The shared Thread shows a line when its tab is shared and when the share ends (spec 2.16). */
@Injectable()
export class SharedTabThreadLines implements OnModuleInit {
  private readonly logger = new Logger(SharedTabThreadLines.name);

  constructor(
    private readonly events: EventBus,
    private readonly threads: Threads,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(SharedTabStarted, ({ threadId, userName, route, access }) =>
      this.line(threadId, sharedLine(userName, route, access)),
    );
    this.events.subscribe(SharedTabEnded, ({ threadId, why }) =>
      this.line(threadId, endedLine(why)),
    );
  }

  private async line(threadId: string, text: string): Promise<void> {
    try {
      await this.threads.logLine(threadId, text);
    } catch (error) {
      // The Thread may be gone; a missing line never ends or blocks a share.
      this.logger.warn(`The shared tab's line wasn't logged in ${threadId}: ${String(error)}`);
    }
  }
}
