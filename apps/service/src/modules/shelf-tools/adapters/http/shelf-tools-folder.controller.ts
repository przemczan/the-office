import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  UseFilters,
} from "@nestjs/common";
import {
  chooseShelfToolsFolderSchema,
  shelfToolLeftoverIdSchema,
  type ChooseShelfToolsFolder,
  type ShelfToolFolderMarks,
  type ShelfToolsFolder,
} from "@the-office/contracts";
import type { z } from "zod";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { ToolFolderMoves } from "../../application/tool-folder-moves.js";
import { ToolFolderViews } from "../../application/tool-folder-views.js";
import { toToolsFolderResponse } from "./shelf-tool-folder-responses.js";
import { ShelfToolRefusalsFilter } from "./shelf-tool-refusals.filter.js";
import { UsersOwnTab } from "./users-own-tab.js";

/** The tools' folder and the move to another one, the users' alone (spec §2.17, "The tools' folder"). */
@Controller("shelf-tools-folder")
@UseFilters(ShelfToolRefusalsFilter)
export class ShelfToolsFolderController {
  constructor(
    private readonly views: ToolFolderViews,
    private readonly moves: ToolFolderMoves,
    private readonly usersOwnTab: UsersOwnTab,
  ) {}

  @Get()
  async read(): Promise<ShelfToolsFolder> {
    return toToolsFolderResponse(await this.views.overview());
  }

  @Get("marks")
  async marks(): Promise<ShelfToolFolderMarks> {
    const { toolsFolder, tools } = await this.views.marks();
    return { toolsFolder, tools: [...tools] };
  }

  @Put()
  async choose(
    @Body(new ContractPipe(chooseShelfToolsFolderSchema)) choice: ChooseShelfToolsFolder,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ShelfToolsFolder> {
    this.usersOwnTab.refuseShared(signedIn.signedInDeviceId);
    await this.moves.choose(choice, userOf(signedIn));
    return this.read();
  }

  @Post("move-the-rest")
  @HttpCode(HttpStatus.OK)
  async moveTheRest(@SignedIn() { signedInDeviceId }: SignedIn): Promise<ShelfToolsFolder> {
    this.usersOwnTab.refuseShared(signedInDeviceId);
    await this.moves.moveTheRest();
    return this.read();
  }

  @Post("cancel-move")
  @HttpCode(HttpStatus.OK)
  cancelMove(@SignedIn() { signedInDeviceId }: SignedIn): Promise<ShelfToolsFolder> {
    this.usersOwnTab.refuseShared(signedInDeviceId);
    this.moves.cancel();
    return this.read();
  }

  @Post("leftovers/:leftoverId/remove")
  @HttpCode(HttpStatus.OK)
  async removeLeftover(
    @Param(new ContractPipe(shelfToolLeftoverIdSchema))
    { leftoverId }: z.infer<typeof shelfToolLeftoverIdSchema>,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ShelfToolsFolder> {
    this.usersOwnTab.refuseShared(signedIn.signedInDeviceId);
    await this.moves.removeLeftover(leftoverId, userOf(signedIn));
    return this.read();
  }
}
