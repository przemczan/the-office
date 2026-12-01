import { Module, type DynamicModule, type ModuleMetadata } from "@nestjs/common";
import { EngineModule } from "../engine/index.js";
import { ScheduleModule } from "../../platform/schedule/schedule.module.js";
import { ConversationsThreads } from "./adapters/conversations/conversations-threads.js";
import { SharedTabThreadLines } from "./adapters/conversations/shared-tab-thread-lines.js";
import { SharedTabsController } from "./adapters/http/shared-tabs.controller.js";
import { PageBridgeOfficeTools } from "./adapters/office-tools/page-bridge-office-tools.js";
import {
  PeopleOperateThePageAuthority,
  PeopleReadThePageAuthority,
} from "./adapters/people/people-read-the-page-authority.js";
import { SharedTabWebEvents } from "./adapters/web-events/shared-tab-web-events.js";
import { ContractPageAnswers } from "./adapters/websocket/contract-page-answers.js";
import { PageBridgeRoute } from "./adapters/websocket/page-bridge-route.js";
import { PageOperations } from "./application/page-operations.js";
import { PageReads } from "./application/page-reads.js";
import { PendingPageRequests } from "./application/pending-page-requests.js";
import { SharedTabs } from "./application/shared-tabs.js";
import { PageAnswers } from "./ports/page-answers.js";
import { OperateThePageAuthority, ReadThePageAuthority, Threads } from "./ports/threads.js";

export interface PageBridgeModuleOptions {
  /** Conversations (its Threads and session stops) and People (a Role's Authority). */
  readonly imports: NonNullable<ModuleMetadata["imports"]>;
}

@Module({})
export class PageBridgeModule {
  static register({ imports }: PageBridgeModuleOptions): DynamicModule {
    return {
      module: PageBridgeModule,
      imports: [...imports, EngineModule, ScheduleModule],
      controllers: [SharedTabsController],
      providers: [
        { provide: Threads, useClass: ConversationsThreads },
        { provide: ReadThePageAuthority, useClass: PeopleReadThePageAuthority },
        { provide: OperateThePageAuthority, useClass: PeopleOperateThePageAuthority },
        { provide: PageAnswers, useClass: ContractPageAnswers },
        PendingPageRequests,
        SharedTabs,
        PageReads,
        PageOperations,
        PageBridgeRoute,
        PageBridgeOfficeTools,
        SharedTabThreadLines,
        SharedTabWebEvents,
      ],
      exports: [SharedTabs],
    };
  }
}
