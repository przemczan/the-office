import { Injectable, type OnModuleInit } from "@nestjs/common";
import { PAGE_BRIDGE_PATH_PATTERN } from "@the-office/contracts";
import { z } from "zod";
import { WebSocketRoutes } from "../../../../platform/websocket/websocket-routes.js";
import { SharedTabs } from "../../application/shared-tabs.js";
import { PageBridgeSocketLink } from "./page-bridge-socket-link.js";

const sharedTabIdSchema = z.uuid();

/** Serves each shared tab's socket, signed in, at `PAGE_BRIDGE_PATH_PATTERN`. */
@Injectable()
export class PageBridgeRoute implements OnModuleInit {
  constructor(
    private readonly routes: WebSocketRoutes,
    private readonly tabs: SharedTabs,
  ) {}

  onModuleInit(): void {
    this.routes.register(PAGE_BRIDGE_PATH_PATTERN, (client, signedIn, params) => {
      const link = new PageBridgeSocketLink(client);
      const id = sharedTabIdSchema.safeParse(params["sharedTabId"]);
      if (!id.success) {
        link.closeAsEnded("There is no such shared tab.");
        return;
      }
      this.tabs.attach(id.data, link, signedIn);
    });
  }
}
