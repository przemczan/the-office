import { Module, type DynamicModule, type ModuleMetadata } from "@nestjs/common";
import { ScheduleModule } from "../../platform/schedule/schedule.module.js";
import { ConversationsCommandChatThreads } from "./adapters/conversations/conversations-command-chat-threads.js";
import { InstalledAppsController } from "./adapters/http/installed-apps.controller.js";
import { ServersController } from "./adapters/http/servers.controller.js";
import { InstalledAppOfficeTools } from "./adapters/office-tools/installed-app-office-tools.js";
import { PostgresCommandChatRepository } from "./adapters/postgres/postgres-command-chat-repository.js";
import { PostgresInstalledAppRepository } from "./adapters/postgres/postgres-installed-app-repository.js";
import { PostgresServerRepository } from "./adapters/postgres/postgres-server-repository.js";
import { ProjectsInstalledAppProjects } from "./adapters/projects/projects-installed-app-projects.js";
import { SshKeygenServerKeys } from "./adapters/ssh/ssh-keygen-server-keys.js";
import { SshServerConnections } from "./adapters/ssh/ssh-server-connections.js";
import { InstalledAppWebEvents } from "./adapters/websocket/installed-app-web-events.js";
import { ServerWebEvents } from "./adapters/websocket/server-web-events.js";
import { WorkFireAlarm } from "./adapters/work/work-fire-alarm.js";
import { CommandChats } from "./application/command-chats.js";
import { InstalledAppChanges } from "./application/installed-app-changes.js";
import { InstalledAppReadings } from "./application/installed-app-readings.js";
import { InstalledApps } from "./application/installed-apps.js";
import { ServerQuestions } from "./application/server-questions.js";
import { Servers } from "./application/servers.js";
import { CommandChatRepository, CommandChatThreads } from "./ports/command-chats.js";
import { InstalledAppProjects } from "./ports/installed-app-projects.js";
import { InstalledAppRepository } from "./ports/installed-app-repository.js";
import { OfficeFireAlarm } from "./ports/office-fire-alarm.js";
import { ServerConnections } from "./ports/server-connections.js";
import { ServerKeys } from "./ports/server-keys.js";
import { ServerRepository } from "./ports/server-repository.js";

export interface InstalledAppsModuleOptions {
  /**
   * Projects' `ProjectService`, Work's `FireAlarmService`, Conversations' `ThreadService` and
   * `SessionThreads`, People's `Duties` and `RoleCards`, and the Engine's `OfficeToolRegistry`.
   */
  readonly imports: NonNullable<ModuleMetadata["imports"]>;
}

@Module({})
export class InstalledAppsModule {
  static register({ imports }: InstalledAppsModuleOptions): DynamicModule {
    return {
      module: InstalledAppsModule,
      imports: [...imports, ScheduleModule],
      controllers: [ServersController, InstalledAppsController],
      providers: [
        { provide: ServerRepository, useClass: PostgresServerRepository },
        { provide: ServerConnections, useClass: SshServerConnections },
        { provide: ServerKeys, useClass: SshKeygenServerKeys },
        { provide: InstalledAppRepository, useClass: PostgresInstalledAppRepository },
        { provide: InstalledAppProjects, useClass: ProjectsInstalledAppProjects },
        { provide: OfficeFireAlarm, useClass: WorkFireAlarm },
        { provide: CommandChatRepository, useClass: PostgresCommandChatRepository },
        { provide: CommandChatThreads, useClass: ConversationsCommandChatThreads },
        CommandChats,
        InstalledAppOfficeTools,
        InstalledAppChanges,
        InstalledAppReadings,
        InstalledApps,
        InstalledAppWebEvents,
        ServerQuestions,
        Servers,
        ServerWebEvents,
      ],
    };
  }
}
