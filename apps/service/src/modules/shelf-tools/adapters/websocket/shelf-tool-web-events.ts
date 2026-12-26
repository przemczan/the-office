import { Injectable, type OnModuleInit } from "@nestjs/common";
import type { ShelfToolWebEvent } from "@the-office/contracts";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import { ShelfToolChanged } from "../../domain/shelf-tool-events.js";

/** Each change of a tool reaches the web by its id alone, so an open shelf reads it again. */
@Injectable()
export class ShelfToolWebEvents implements OnModuleInit {
  constructor(private readonly forwarding: WebEventForwarding) {}

  onModuleInit(): void {
    this.forwarding.forward(
      ShelfToolChanged,
      ({ toolId }): Omit<ShelfToolWebEvent, "occurredAt"> => ({
        type: "shelf-tool.changed",
        toolId,
      }),
    );
  }
}
