import { Injectable, type OnModuleInit } from "@nestjs/common";
import type { SharedTabWebEvent } from "@the-office/contracts";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import { SharedTabEnded, SharedTabStarted } from "../../domain/shared-tab-events.js";

/**
 * A share starting or ending reaches the web as `shared-tab.changed`, to the sharing user's
 * connections alone, so every tab of theirs shows its badge as it is.
 */
@Injectable()
export class SharedTabWebEvents implements OnModuleInit {
  constructor(private readonly forwarding: WebEventForwarding) {}

  onModuleInit(): void {
    this.forwarding.forwardToUser(
      SharedTabStarted,
      ({ userId }) => userId,
      ({ sharedTabId, userId }): Omit<SharedTabWebEvent, "occurredAt"> => ({
        type: "shared-tab.changed",
        sharedTabId,
        userId,
        state: "started",
      }),
    );
    this.forwarding.forwardToUser(
      SharedTabEnded,
      ({ userId }) => userId,
      ({ sharedTabId, userId }): Omit<SharedTabWebEvent, "occurredAt"> => ({
        type: "shared-tab.changed",
        sharedTabId,
        userId,
        state: "ended",
      }),
    );
  }
}
