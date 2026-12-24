import { Injectable, type OnModuleInit } from "@nestjs/common";
import type { ServerWebEvent } from "@the-office/contracts";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import { ServerAdded, ServerChanged, ServerRemoved } from "../../domain/server-events.js";

type WebEventOf<Type extends ServerWebEvent["type"]> = Omit<
  Extract<ServerWebEvent, { type: Type }>,
  "occurredAt"
>;

/** Each change of a Server reaches the web by its id alone, so an open list reads it again. */
@Injectable()
export class ServerWebEvents implements OnModuleInit {
  constructor(private readonly forwarding: WebEventForwarding) {}

  onModuleInit(): void {
    this.forwarding.forward(ServerAdded, ({ serverId }): WebEventOf<"server.added"> => ({
      type: "server.added",
      serverId,
    }));
    this.forwarding.forward(ServerChanged, ({ serverId }): WebEventOf<"server.changed"> => ({
      type: "server.changed",
      serverId,
    }));
    this.forwarding.forward(ServerRemoved, ({ serverId }): WebEventOf<"server.removed"> => ({
      type: "server.removed",
      serverId,
    }));
  }
}
