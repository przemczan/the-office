import { Injectable, type OnModuleInit } from "@nestjs/common";
import { DatabaseAnswerMaskRegistry } from "../../../conversations/index.js";
import { InstalledApps } from "../../application/installed-apps.js";
import { textForAgents } from "../../domain/agents-text.js";

/**
 * Hides every Server's address and each app's accounts and Texts to hide in what an Agent reads of
 * the database: the Decisions and Proposals keep an app's commands as the user reads them.
 */
@Injectable()
export class InstalledAppDatabaseAnswerMask implements OnModuleInit {
  constructor(
    private readonly registry: DatabaseAnswerMaskRegistry,
    private readonly apps: InstalledApps,
  ) {}

  onModuleInit(): void {
    this.registry.register(async () => {
      const found = await this.apps.list();
      return {
        mask: (text) =>
          found.reduce((shown, { app, server }) => textForAgents(shown, app, server), text),
      };
    });
  }
}
