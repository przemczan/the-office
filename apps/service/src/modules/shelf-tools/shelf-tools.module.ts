import { Module, type DynamicModule, type ModuleMetadata } from "@nestjs/common";
import { ScheduleModule } from "../../platform/schedule/schedule.module.js";
import { ConversationsSessionMakers } from "./adapters/conversations/conversations-session-makers.js";
import { ConversationsToolThreads } from "./adapters/conversations/conversations-tool-threads.js";
import { ShelfToolMentions } from "./adapters/conversations/shelf-tool-mentions.js";
import { FolderOfficeFonts } from "./adapters/files/folder-office-fonts.js";
import { OpenTools } from "./adapters/http/open-tools.js";
import { ShelfToolOfficeActionsController } from "./adapters/http/shelf-tool-office-actions.controller.js";
import { ShelfToolsController } from "./adapters/http/shelf-tools.controller.js";
import { ToolPagesController } from "./adapters/http/tool-pages.controller.js";
import { ShelfToolOfficeActions } from "./adapters/office-actions/shelf-tool-office-actions.js";
import { ShelfToolMakingTools } from "./adapters/office-tools/shelf-tool-making-tools.js";
import { ShelfToolReadingTools } from "./adapters/office-tools/shelf-tool-reading-tools.js";
import { PageBridgeOperatedTabs } from "./adapters/page-bridge/page-bridge-operated-tabs.js";
import { PostgresShelfToolRepository } from "./adapters/postgres/postgres-shelf-tool-repository.js";
import { ShelfToolWebEvents } from "./adapters/websocket/shelf-tool-web-events.js";
import { ShelfTools } from "./application/shelf-tools.js";
import { ToolPages } from "./application/tool-pages.js";
import { OfficeFonts } from "./ports/office-fonts.js";
import { OperatedTabs } from "./ports/operated-tabs.js";
import { SessionMakers } from "./ports/session-makers.js";
import { ShelfToolRepository } from "./ports/shelf-tool-repository.js";
import { ToolThreads } from "./ports/tool-threads.js";

export interface ShelfToolsModuleOptions {
  /**
   * Conversations' `SessionThreads`, `ThreadService`, `ThreadCards` and `ShelfToolMentionRegistry`,
   * Page bridge's `SharedTabs` and the Engine's `OfficeToolRegistry`.
   */
  readonly imports: NonNullable<ModuleMetadata["imports"]>;
  /** The folder of The Office's own fonts, which `office.css` gives every tool. */
  readonly fontsFolder: string;
}

@Module({})
export class ShelfToolsModule {
  static register({ imports, fontsFolder }: ShelfToolsModuleOptions): DynamicModule {
    return {
      module: ShelfToolsModule,
      imports: [...imports, ScheduleModule],
      controllers: [ShelfToolsController, ShelfToolOfficeActionsController, ToolPagesController],
      providers: [
        { provide: ShelfToolRepository, useClass: PostgresShelfToolRepository },
        { provide: SessionMakers, useClass: ConversationsSessionMakers },
        { provide: ToolThreads, useClass: ConversationsToolThreads },
        { provide: OperatedTabs, useClass: PageBridgeOperatedTabs },
        { provide: OfficeFonts, useFactory: () => new FolderOfficeFonts(fontsFolder) },
        OpenTools,
        ShelfToolMakingTools,
        ShelfToolMentions,
        ShelfToolOfficeActions,
        ShelfToolReadingTools,
        ShelfTools,
        ShelfToolWebEvents,
        ToolPages,
      ],
    };
  }
}
