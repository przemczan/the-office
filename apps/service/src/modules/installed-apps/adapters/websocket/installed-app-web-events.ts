import { Injectable, type OnModuleInit } from "@nestjs/common";
import type { InstalledAppWebEvent } from "@the-office/contracts";
import { WebEventForwarding } from "../../../../platform/websocket/web-event-forwarding.js";
import { InstalledAppChanged } from "../../domain/installed-app-events.js";

/** Each change of an Installed app reaches the web by its ids alone, so an open page reads it again. */
@Injectable()
export class InstalledAppWebEvents implements OnModuleInit {
  constructor(private readonly forwarding: WebEventForwarding) {}

  onModuleInit(): void {
    this.forwarding.forward(
      InstalledAppChanged,
      ({ installedAppId, projectId }): Omit<InstalledAppWebEvent, "occurredAt"> => ({
        type: "installed-app.changed",
        installedAppId,
        projectId,
      }),
    );
  }
}
