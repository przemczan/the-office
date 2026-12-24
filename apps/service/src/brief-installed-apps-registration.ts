import { Injectable, type OnModuleInit } from "@nestjs/common";
import { BriefInstalledAppRegistry } from "./modules/conversations/index.js";
import { AppsForAgents } from "./modules/installed-apps/index.js";
import { ThreadWorkPlaces } from "./modules/work/index.js";

/**
 * Gives the Brief the Installed apps part Installed apps reads (spec §2.5, "The Brief"): the apps a
 * person may see, of the Projects Work says the Thread's work spans, or of every Project for a chat.
 * The composition root fills Conversations' own registry, as Installed apps opens chats through
 * Conversations.
 */
@Injectable()
export class BriefInstalledAppsRegistration implements OnModuleInit {
  constructor(
    private readonly registry: BriefInstalledAppRegistry,
    private readonly apps: AppsForAgents,
    private readonly workPlaces: ThreadWorkPlaces,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      forPerson: async (roleKey, work) =>
        this.apps.forPerson(
          roleKey,
          work === undefined ? undefined : (await this.workPlaces.ofWork(work)).projectIds,
        ),
    });
  }
}
