import { Injectable, type OnModuleInit } from "@nestjs/common";
import type {
  ShelfToolDataWebEvent,
  ShelfToolRecordWebEvent,
  ShelfToolWebEvent,
} from "@the-office/contracts";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import {
  ShelfToolChanged,
  ShelfToolDataChanged,
  ShelfToolRecordChanged,
} from "../../domain/shelf-tool-events.js";

/** Each change of a tool, its saved data or its record reaches the web by its id, never with what was saved. */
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
    this.forwarding.forward(
      ShelfToolDataChanged,
      ({ toolId, page, names }): Omit<ShelfToolDataWebEvent, "occurredAt"> => ({
        type: "shelf-tool.data-changed",
        toolId,
        page,
        names: names && [...names],
      }),
    );
    this.forwarding.forward(
      ShelfToolRecordChanged,
      ({ toolId }): Omit<ShelfToolRecordWebEvent, "occurredAt"> => ({
        type: "shelf-tool.record-changed",
        toolId,
      }),
    );
  }
}
