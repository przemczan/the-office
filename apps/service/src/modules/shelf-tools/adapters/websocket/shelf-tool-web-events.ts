import { Injectable, type OnModuleInit } from "@nestjs/common";
import type {
  ShelfToolDataWebEvent,
  ShelfToolEventWebEvent,
  ShelfToolFoldersWebEvent,
  ShelfToolRecordWebEvent,
  ShelfToolWebEvent,
} from "@the-office/contracts";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import {
  ShelfToolChanged,
  ShelfToolDataChanged,
  ShelfToolFoldersChanged,
  ShelfToolRecordChanged,
  ShelfToolTold,
} from "../../domain/shelf-tool-events.js";

/** Each change of a tool, its saved data or its record reaches the web by its id, never with what was saved; an event it is told of reaches it for the tool's open pages. */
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
    this.forwarding.forward(
      ShelfToolFoldersChanged,
      (): Omit<ShelfToolFoldersWebEvent, "occurredAt"> => ({ type: "shelf-tool.folders-changed" }),
    );
    this.forwarding.forward(
      ShelfToolTold,
      ({ toolId, event }): Omit<ShelfToolEventWebEvent, "occurredAt"> => ({
        type: "shelf-tool.event",
        toolId,
        event: { ...event, at: event.at.toISOString() },
      }),
    );
  }
}
