import { Module, type DynamicModule, type ModuleMetadata } from "@nestjs/common";
import { ExternalCallsModule } from "../../platform/external-calls/external-calls.module.js";
import { ScheduleModule } from "../../platform/schedule/schedule.module.js";
import { ConversationsAgentSessions } from "./adapters/conversations/conversations-agent-sessions.js";
import { ConversationsCommandChatThreads } from "./adapters/conversations/conversations-command-chat-threads.js";
import { DeniedCalls } from "./adapters/conversations/denied-calls.js";
import { InstalledAppDatabaseAnswerMask } from "./adapters/conversations/installed-app-database-answer-mask.js";
import { InstalledAppMentions } from "./adapters/conversations/installed-app-mentions.js";
import { InstalledAppsController } from "./adapters/http/installed-apps.controller.js";
import { ServersController } from "./adapters/http/servers.controller.js";
import { AppsForAgents } from "./adapters/office-tools/apps-for-agents.js";
import { CallsOnApps } from "./adapters/office-tools/calls-on-apps.js";
import { CommandOnServerTool } from "./adapters/office-tools/command-on-server-tool.js";
import { InstalledAppNotesTool } from "./adapters/office-tools/installed-app-notes-tool.js";
import { InstalledAppOfficeTools } from "./adapters/office-tools/installed-app-office-tools.js";
import { InstalledAppOperationTools } from "./adapters/office-tools/installed-app-operation-tools.js";
import { InstalledAppReadingTools } from "./adapters/office-tools/installed-app-reading-tools.js";
import { PostgresCommandChatRepository } from "./adapters/postgres/postgres-command-chat-repository.js";
import { PostgresInstalledAppRepository } from "./adapters/postgres/postgres-installed-app-repository.js";
import { PostgresServerRepository } from "./adapters/postgres/postgres-server-repository.js";
import { ProjectsInstalledAppProjects } from "./adapters/projects/projects-installed-app-projects.js";
import { SshKeygenServerKeys } from "./adapters/ssh/ssh-keygen-server-keys.js";
import { SshServerConnections } from "./adapters/ssh/ssh-server-connections.js";
import { InstalledAppWebEvents } from "./adapters/websocket/installed-app-web-events.js";
import { ServerWebEvents } from "./adapters/websocket/server-web-events.js";
import { WorkFireAlarm } from "./adapters/work/work-fire-alarm.js";
import { AnyCommands } from "./application/any-commands.js";
import { CommandChats } from "./application/command-chats.js";
import { FullAccessSwitch } from "./application/full-access-switch.js";
import { InstalledAppChanges } from "./application/installed-app-changes.js";
import { InstalledAppReadings } from "./application/installed-app-readings.js";
import { InstalledAppsForTools } from "./application/installed-apps-for-tools.js";
import { InstalledApps } from "./application/installed-apps.js";
import { NotesRead } from "./application/notes-read.js";
import { ServerQuestions } from "./application/server-questions.js";
import { Servers } from "./application/servers.js";
import { AgentSessions } from "./ports/agent-sessions.js";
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
   * `SessionThreads`, `SessionStops`, `DatabaseAnswerMaskRegistry` and `ServerMentionRegistry`, People's `Duties` and `RoleCards`, and the Engine's `OfficeToolRegistry`.
   */
  readonly imports: NonNullable<ModuleMetadata["imports"]>;
}

@Module({})
export class InstalledAppsModule {
  static register({ imports }: InstalledAppsModuleOptions): DynamicModule {
    return {
      module: InstalledAppsModule,
      imports: [...imports, ExternalCallsModule, ScheduleModule],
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
        { provide: AgentSessions, useClass: ConversationsAgentSessions },
        AnyCommands,
        AppsForAgents,
        CallsOnApps,
        CommandChats,
        CommandOnServerTool,
        DeniedCalls,
        FullAccessSwitch,
        InstalledAppDatabaseAnswerMask,
        InstalledAppMentions,
        InstalledAppNotesTool,
        InstalledAppOfficeTools,
        InstalledAppOperationTools,
        InstalledAppReadingTools,
        NotesRead,
        InstalledAppChanges,
        InstalledAppReadings,
        InstalledApps,
        InstalledAppsForTools,
        InstalledAppWebEvents,
        ServerQuestions,
        Servers,
        ServerWebEvents,
      ],
      // The first for the Brief, which the composition root gives its Installed apps part; the other for the Tool shelf.
      exports: [AppsForAgents, InstalledAppsForTools],
    };
  }
}
