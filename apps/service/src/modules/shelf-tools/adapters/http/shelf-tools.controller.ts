import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseFilters,
} from "@nestjs/common";
import {
  shelfToolFileQuerySchema,
  shelfToolLookSchema,
  TOOL_PAGES_PATH,
  type RemovedShelfToolList,
  type ShelfTool as ShelfToolResponse,
  type ShelfToolFile,
  type ShelfToolFileList,
  type ShelfToolFileQuery,
  type ShelfToolList,
  type ShelfToolLook,
  type ShelfToolPagePass,
  type ShelfToolPeople,
  type ShelfToolsReadingApp,
} from "@the-office/contracts";
import type { Request } from "express";
import { z } from "zod";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn } from "../../../../platform/http/signed-in-requests.js";
import { ShelfTools } from "../../application/shelf-tools.js";
import { ToolExamples } from "../../application/tool-examples.js";
import { ToolPages } from "../../application/tool-pages.js";
import { ShelfToolRefused } from "../../domain/shelf-tool-refused.js";
import { textOf } from "../../domain/tool-files.js";
import { OpenTools } from "./open-tools.js";
import { ShelfToolRefusalsFilter } from "./shelf-tool-refusals.filter.js";
import {
  toExampleResponse,
  toReadingAppResponse,
  toRemovedResponse,
  toSummaryResponse,
} from "./shelf-tool-responses.js";
import { UsersOwnTab } from "./users-own-tab.js";

const toolParamsSchema = z.object({ toolId: z.uuid() });
type ToolParams = z.infer<typeof toolParamsSchema>;
const appParamsSchema = z.object({ appId: z.uuid() });
const versionParamsSchema = toolParamsSchema.extend({
  version: z.coerce.number().int().positive(),
});
type VersionParams = z.infer<typeof versionParamsSchema>;
const passParamsSchema = toolParamsSchema.extend({ pass: z.string() });
type PassParams = z.infer<typeof passParamsSchema>;

/** The Tool shelf's reads, what only a user does there, and the passes its open pages read by. */
@Controller()
@UseFilters(ShelfToolRefusalsFilter)
export class ShelfToolsController {
  constructor(
    private readonly tools: ShelfTools,
    private readonly openTools: OpenTools,
    private readonly pages: ToolPages,
    private readonly usersOwnTab: UsersOwnTab,
    private readonly examples: ToolExamples,
  ) {}

  @Get("shelf-tools")
  async list(): Promise<ShelfToolList> {
    const [tools, examples, removed] = await Promise.all([
      this.tools.onShelf(),
      this.examples.notOnShelf(),
      this.tools.removed(),
    ]);
    return {
      tools: tools.map(toSummaryResponse),
      examples: examples.map(toExampleResponse),
      removedCount: removed.length,
    };
  }

  /** Which tools may read an Installed app, for the app's own page. */
  @Get("installed-apps/:appId/shelf-tools")
  async readingApp(
    @Param(new ContractPipe(appParamsSchema)) { appId }: z.infer<typeof appParamsSchema>,
  ): Promise<ShelfToolsReadingApp> {
    return toReadingAppResponse(await this.tools.readingApp(appId));
  }

  /** Who a user may pick for a tool to ask. */
  @Get("shelf-tools-people")
  async people(): Promise<ShelfToolPeople> {
    return { people: [...(await this.tools.askablePeople())] };
  }

  @Get("shelf-tools/:toolId")
  read(
    @Param(new ContractPipe(toolParamsSchema)) { toolId }: ToolParams,
  ): Promise<ShelfToolResponse> {
    return this.openTools.response(toolId);
  }

  @Get("shelf-tools/:toolId/versions/:version/files")
  async files(
    @Param(new ContractPipe(versionParamsSchema)) { toolId, version }: VersionParams,
  ): Promise<ShelfToolFileList> {
    const files = await this.tools.listedFiles(toolId, version);
    return { files: files.map(({ path, bytes }) => ({ path, bytes })) };
  }

  @Get("shelf-tools/:toolId/versions/:version/file")
  async file(
    @Param(new ContractPipe(versionParamsSchema)) { toolId, version }: VersionParams,
    @Query(new ContractPipe(shelfToolFileQuerySchema)) { path }: ShelfToolFileQuery,
  ): Promise<ShelfToolFile> {
    return { path, text: textOf(await this.tools.file(toolId, version, path)) };
  }

  /** Only the user's own press switches a tool on (spec §2.19, "Who gives access"). */
  @Post("shelf-tools/:toolId/switch-on")
  @HttpCode(HttpStatus.OK)
  async switchOn(
    @Param(new ContractPipe(toolParamsSchema)) { toolId }: ToolParams,
    @SignedIn() { signedInDeviceId }: SignedIn,
  ): Promise<ShelfToolResponse> {
    this.usersOwnTab.refuseShared(signedInDeviceId);
    await this.tools.switchOn(toolId);
    return this.openTools.response(toolId);
  }

  /** Only the user's own press starts it again (spec §2.19, "When it is stopped"). */
  @Post("shelf-tools/:toolId/background/start-again")
  @HttpCode(HttpStatus.OK)
  async startBackgroundAgain(
    @Param(new ContractPipe(toolParamsSchema)) { toolId }: ToolParams,
    @SignedIn() { signedInDeviceId }: SignedIn,
  ): Promise<ShelfToolResponse> {
    this.usersOwnTab.refuseShared(signedInDeviceId);
    await this.tools.startBackgroundAgain(toolId);
    return this.openTools.response(toolId);
  }

  @Post("shelf-tools/:toolId/page-passes")
  @HttpCode(HttpStatus.CREATED)
  async open(
    @Param(new ContractPipe(toolParamsSchema)) { toolId }: ToolParams,
    @Body(new ContractPipe(shelfToolLookSchema)) look: ShelfToolLook,
    @Req() request: Request,
  ): Promise<ShelfToolPagePass> {
    refuseIpv6Host(request.headers.host);
    const { pass, version, page } = await this.pages.open(toolId, look);
    return { pass, version, address: `${TOOL_PAGES_PATH}/${pass}/${page}` };
  }

  @Delete("shelf-tools/:toolId/page-passes/:pass")
  @HttpCode(HttpStatus.NO_CONTENT)
  close(@Param(new ContractPipe(passParamsSchema)) { toolId, pass }: PassParams): void {
    this.pages.close(toolId, pass);
  }

  @Get("removed-shelf-tools")
  async removed(): Promise<RemovedShelfToolList> {
    const tools = await this.tools.removed();
    return {
      tools: tools.flatMap((tool) =>
        tool.removed ? [toRemovedResponse({ ...tool, removed: tool.removed })] : [],
      ),
    };
  }

  @Delete("removed-shelf-tools/:toolId")
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteForGood(
    @Param(new ContractPipe(toolParamsSchema)) { toolId }: ToolParams,
    @SignedIn() { signedInDeviceId }: SignedIn,
  ): Promise<void> {
    this.usersOwnTab.refuseShared(signedInDeviceId);
    await this.tools.deleteForGood(toolId);
  }
}

/** A Content-Security-Policy can't name an IPv6 address, so a tool there couldn't load its files. */
function refuseIpv6Host(host: string | undefined): void {
  if (!host?.startsWith("[")) return;
  throw new ShelfToolRefused([
    "A tool doesn't open while The Office is open at an IPv6 address. Open The Office at its name or its IPv4 address.",
  ]);
}
