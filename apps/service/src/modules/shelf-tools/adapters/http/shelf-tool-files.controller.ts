import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseFilters,
} from "@nestjs/common";
import {
  shelfToolFileEntryQuerySchema,
  type ShelfToolFileEntryQuery,
  type ShelfToolFileToOpen,
  type ShelfToolFiles,
} from "@the-office/contracts";
import { z } from "zod";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { ToolCalls } from "../../application/tool-calls.js";
import { ToolFolderViews } from "../../application/tool-folder-views.js";
import { ToolFolders } from "../../application/tool-folders.js";
import { outcomeOf } from "./shelf-tool-create-responses.js";
import { toFilesResponse } from "./shelf-tool-folder-responses.js";
import { ShelfToolRefusalsFilter } from "./shelf-tool-refusals.filter.js";
import { UsersOwnTab } from "./users-own-tab.js";

const paramsSchema = z.object({ toolId: z.uuid() });

/** A tool's own folder, as its Data tab shows it (spec §2.19.1, "Files"). */
@Controller("shelf-tools/:toolId")
@UseFilters(ShelfToolRefusalsFilter)
export class ShelfToolFilesController {
  constructor(
    private readonly views: ToolFolderViews,
    private readonly folders: ToolFolders,
    private readonly calls: ToolCalls,
    private readonly usersOwnTab: UsersOwnTab,
  ) {}

  @Get("files")
  async read(
    @Param(new ContractPipe(paramsSchema)) { toolId }: z.infer<typeof paramsSchema>,
  ): Promise<ShelfToolFiles> {
    return toFilesResponse(await this.views.ofTool(toolId));
  }

  /** For the open tool's page: a refusal is an answer too, for the tool to read. */
  @Get("files/entry")
  async entry(
    @Param(new ContractPipe(paramsSchema)) { toolId }: z.infer<typeof paramsSchema>,
    @Query(new ContractPipe(shelfToolFileEntryQuerySchema)) { path }: ShelfToolFileEntryQuery,
  ): Promise<ShelfToolFileToOpen> {
    return outcomeOf(() => this.calls.fileToOpen(toolId, path));
  }

  /** Makes a new folder for a tool whose own is gone. */
  @Post("folder")
  @HttpCode(HttpStatus.OK)
  async makeFolder(
    @Param(new ContractPipe(paramsSchema)) { toolId }: z.infer<typeof paramsSchema>,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ShelfToolFiles> {
    this.usersOwnTab.refuseShared(signedIn.signedInDeviceId);
    await this.folders.makeAnew(toolId, userOf(signedIn));
    return toFilesResponse(await this.views.ofTool(toolId));
  }
}
