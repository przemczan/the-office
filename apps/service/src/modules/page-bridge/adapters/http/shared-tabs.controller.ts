import {
  Body,
  Catch,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseFilters,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";
import {
  startSharedTabRequestSchema,
  type SharedTab as SharedTabResponse,
  type StartSharedTabRequest,
} from "@the-office/contracts";
import type { Response } from "express";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn } from "../../../../platform/http/signed-in-requests.js";
import { SharedTabs } from "../../application/shared-tabs.js";
import { PageBridgeRefused, SharedTabNotFound } from "../../domain/page-bridge-refused.js";
import type { SharedTab } from "../../domain/shared-tab.js";

/** A refused share answers 422 with its words; no such share answers 404. */
@Catch(PageBridgeRefused, SharedTabNotFound)
export class PageBridgeRefusalsFilter implements ExceptionFilter<
  PageBridgeRefused | SharedTabNotFound
> {
  catch(error: PageBridgeRefused | SharedTabNotFound, host: ArgumentsHost): void {
    const statusCode =
      error instanceof SharedTabNotFound ? HttpStatus.NOT_FOUND : HttpStatus.UNPROCESSABLE_ENTITY;
    host.switchToHttp().getResponse<Response>().status(statusCode).json({
      statusCode,
      message: error.message,
    });
  }
}

/**
 * The user's shared tabs (spec 2.16): share, stop and list their own. Only the signed-in user
 * does any of it; no Office tool does.
 */
@Controller("shared-tabs")
@UseFilters(PageBridgeRefusalsFilter)
export class SharedTabsController {
  constructor(private readonly tabs: SharedTabs) {}

  @Get()
  list(@SignedIn() signedIn: SignedIn): { sharedTabs: SharedTabResponse[] } {
    return { sharedTabs: this.tabs.listOf(signedIn.userId).map(sharedTabResponse) };
  }

  @Post()
  async start(
    @Body(new ContractPipe(startSharedTabRequestSchema)) given: StartSharedTabRequest,
    @SignedIn() signedIn: SignedIn,
  ): Promise<SharedTabResponse> {
    const { threadId, access = "read", route } = given;
    return sharedTabResponse(await this.tabs.start(signedIn, { threadId, access, route }));
  }

  @Delete(":id")
  @HttpCode(204)
  stop(@Param("id", ParseUUIDPipe) id: string, @SignedIn() signedIn: SignedIn): Promise<void> {
    return this.tabs.stop(id, signedIn);
  }
}

export function sharedTabResponse(tab: SharedTab): SharedTabResponse {
  return {
    id: tab.id,
    thread: tab.thread,
    access: tab.access,
    startedAt: tab.startedAt.toISOString(),
    route: tab.route,
    pageTitle: tab.pageTitle,
    state: tab.state,
  };
}
