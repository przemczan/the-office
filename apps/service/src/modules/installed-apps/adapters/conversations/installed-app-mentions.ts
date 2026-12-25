import { Injectable, type OnModuleInit } from "@nestjs/common";
import {
  ServerMentionRegistry,
  type ServerMention,
  type ServerMentionSource,
} from "../../../conversations/index.js";
import { InstalledApps } from "../../application/installed-apps.js";
import { Servers } from "../../application/servers.js";
import { MARK_LABELS } from "../../domain/installed-app.js";
import { SERVER_STATE_LABELS, serverState } from "../../domain/server.js";
import { AppsForAgents, type SeenApp } from "../office-tools/apps-for-agents.js";
import { placeWords, statusWords } from "../office-tools/words-for-agents.js";

const NOT_SHOWN =
  "The user mentioned an Installed app Agents may not see: its permissions are off.";

/**
 * Gives whoever answers the record of each Server and Installed app a message mentions (spec §2.4,
 * §2.18): never a Server's address, port or host key, and nothing of an app Agents may not see.
 */
@Injectable()
export class InstalledAppMentions implements ServerMentionSource, OnModuleInit {
  constructor(
    private readonly registry: ServerMentionRegistry,
    private readonly servers: Servers,
    private readonly apps: InstalledApps,
    private readonly appsForAgents: AppsForAgents,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  recordFor(roleKey: string, mention: ServerMention): Promise<string | undefined> {
    return mention.kind === "server"
      ? this.serverRecord(mention.serverId)
      : this.appRecord(roleKey, mention.installedAppId);
  }

  private async serverRecord(id: string): Promise<string | undefined> {
    const server = (await this.servers.list()).find((each) => each.id === id);
    if (server === undefined) return undefined;
    const here = (await this.appsForAgents.seen()).filter(({ app }) => app.serverId === id);
    return [
      `Server ${server.name}, id ${server.id}: ${SERVER_STATE_LABELS[serverState(server)]}`,
      ...(here.length === 0
        ? ["No Installed app you may see is on it."]
        : ["Installed apps on it you may see:", ...here.map(appLine)]),
    ].join("\n");
  }

  private async appRecord(roleKey: string, id: string): Promise<string | undefined> {
    const found = (await this.appsForAgents.seen()).find(({ app }) => app.id === id);
    if (found === undefined) {
      const isThere = (await this.apps.list()).some(({ app }) => app.id === id);
      return isThere ? NOT_SHOWN : undefined;
    }
    const mayDo = await this.appsForAgents.mayDoOf(roleKey);
    return [
      `Installed app ${placeWords(found)}, of the Project ${found.projectName}, id ${id}`,
      `Status: ${statusWords(found)}`,
      ...(mayDo === undefined ? [] : [`You may do: ${mayDo(found.app)}`]),
      "Read its Notes and commands with read_installed_app before you do anything there.",
    ].join("\n");
  }
}

function appLine(found: SeenApp): string {
  const { app, projectName } = found;
  return `- ${app.name} (${MARK_LABELS[app.mark]}), of the Project ${projectName}, id ${app.id}: ${statusWords(found)}`;
}
