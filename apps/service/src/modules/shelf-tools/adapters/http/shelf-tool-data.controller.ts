import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  StreamableFile,
  UseFilters,
} from "@nestjs/common";
import {
  giveShelfToolAccessSchema,
  setShelfToolInstalledAppsSchema,
  setShelfToolPeopleSchema,
  setShelfToolProjectsSchema,
  setShelfToolScheduleSchema,
  setShelfToolSecretSchema,
  setShelfToolSitesSchema,
  setShelfToolTokenLimitSchema,
  shelfToolSecretQuerySchema,
  useReviewedShelfToolVersionSchema,
  type GiveShelfToolAccess,
  type SetShelfToolInstalledApps,
  type SetShelfToolPeople,
  type SetShelfToolProjects,
  type SetShelfToolSchedule,
  type SetShelfToolSecret,
  type SetShelfToolSites,
  type SetShelfToolTokenLimit,
  type ShelfTool as ShelfToolResponse,
  type ShelfToolData,
  type ShelfToolSecretQuery,
} from "@the-office/contracts";
import { z } from "zod";
import { dispositionOf } from "../../../../platform/http/content-disposition.js";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { ShelfTools } from "../../application/shelf-tools.js";
import { ToolData } from "../../application/tool-data.js";
import type { ShelfToolAuthor } from "../../domain/shelf-tool.js";
import { OpenTools } from "./open-tools.js";
import { ShelfToolRefusalsFilter } from "./shelf-tool-refusals.filter.js";
import { toDataResponse } from "./shelf-tool-responses.js";
import { UsersOwnTab } from "./users-own-tab.js";

const toolParams = z.object({ toolId: z.uuid() });
const copyParams = toolParams.extend({ copyId: z.uuid() });
const versionParams = toolParams.extend({ version: z.coerce.number().int().positive() });

/**
 * A tool's access and its saved data as the users give and change them. A person a user lets gives
 * access with `give_shelf_tool_access` alone (spec §2.19, "Who gives access"); the rest is the users'
 * alone.
 */
@Controller("shelf-tools/:toolId")
@UseFilters(ShelfToolRefusalsFilter)
export class ShelfToolDataController {
  constructor(
    private readonly tools: ShelfTools,
    private readonly data: ToolData,
    private readonly openTools: OpenTools,
    private readonly usersOwnTab: UsersOwnTab,
  ) {}

  @Put("access")
  async giveAccess(
    @Param(new ContractPipe(toolParams)) { toolId }: z.infer<typeof toolParams>,
    @Body(new ContractPipe(giveShelfToolAccessSchema))
    { version, key, setting, tokenLimit }: GiveShelfToolAccess,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ShelfToolResponse> {
    this.usersOwnTab.refuseShared(signedIn.signedInDeviceId);
    await this.tools.giveAccess(toolId, version, key, setting, authorOf(signedIn), tokenLimit);
    return this.openTools.response(toolId);
  }

  @Put("projects")
  async setProjects(
    @Param(new ContractPipe(toolParams)) { toolId }: z.infer<typeof toolParams>,
    @Body(new ContractPipe(setShelfToolProjectsSchema)) { keys, ...picked }: SetShelfToolProjects,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ShelfToolResponse> {
    this.usersOwnTab.refuseShared(signedIn.signedInDeviceId);
    await this.tools.setProjects(toolId, keys, picked, authorOf(signedIn));
    return this.openTools.response(toolId);
  }

  @Put("installed-apps")
  async setInstalledApps(
    @Param(new ContractPipe(toolParams)) { toolId }: z.infer<typeof toolParams>,
    @Body(new ContractPipe(setShelfToolInstalledAppsSchema))
    { key, installedApps }: SetShelfToolInstalledApps,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ShelfToolResponse> {
    this.usersOwnTab.refuseShared(signedIn.signedInDeviceId);
    await this.tools.setInstalledApps(toolId, key, installedApps, authorOf(signedIn));
    return this.openTools.response(toolId);
  }

  @Put("people")
  async setPeople(
    @Param(new ContractPipe(toolParams)) { toolId }: z.infer<typeof toolParams>,
    @Body(new ContractPipe(setShelfToolPeopleSchema)) { key, people }: SetShelfToolPeople,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ShelfToolResponse> {
    this.usersOwnTab.refuseShared(signedIn.signedInDeviceId);
    await this.tools.setPeople(toolId, key, people, authorOf(signedIn));
    return this.openTools.response(toolId);
  }

  @Put("token-limit")
  async setTokenLimit(
    @Param(new ContractPipe(toolParams)) { toolId }: z.infer<typeof toolParams>,
    @Body(new ContractPipe(setShelfToolTokenLimitSchema)) { tokenLimit }: SetShelfToolTokenLimit,
    @SignedIn() { signedInDeviceId }: SignedIn,
  ): Promise<ShelfToolResponse> {
    this.usersOwnTab.refuseShared(signedInDeviceId);
    await this.tools.setTokenLimit(toolId, tokenLimit);
    return this.openTools.response(toolId);
  }

  @Put("sites")
  async setSites(
    @Param(new ContractPipe(toolParams)) { toolId }: z.infer<typeof toolParams>,
    @Body(new ContractPipe(setShelfToolSitesSchema)) change: SetShelfToolSites,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ShelfToolResponse> {
    this.usersOwnTab.refuseShared(signedIn.signedInDeviceId);
    await this.tools.setSites(
      toolId,
      change.version,
      "site" in change ? change : "whole-internet",
      authorOf(signedIn),
    );
    return this.openTools.response(toolId);
  }

  /** The value is never answered back, told of by an event or logged. */
  @Put("secrets")
  async setSecret(
    @Param(new ContractPipe(toolParams)) { toolId }: z.infer<typeof toolParams>,
    @Body(new ContractPipe(setShelfToolSecretSchema)) { version, ...typed }: SetShelfToolSecret,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ShelfToolResponse> {
    this.usersOwnTab.refuseShared(signedIn.signedInDeviceId);
    await this.tools.setSecret(toolId, version, typed, userOf(signedIn));
    return this.openTools.response(toolId);
  }

  @Delete("secrets")
  async removeSecret(
    @Param(new ContractPipe(toolParams)) { toolId }: z.infer<typeof toolParams>,
    @Query(new ContractPipe(shelfToolSecretQuerySchema)) { name }: ShelfToolSecretQuery,
    @SignedIn() { signedInDeviceId }: SignedIn,
  ): Promise<ShelfToolResponse> {
    this.usersOwnTab.refuseShared(signedInDeviceId);
    await this.tools.removeSecret(toolId, name);
    return this.openTools.response(toolId);
  }

  @Put("schedule")
  async setSchedule(
    @Param(new ContractPipe(toolParams)) { toolId }: z.infer<typeof toolParams>,
    @Body(new ContractPipe(setShelfToolScheduleSchema)) { schedule }: SetShelfToolSchedule,
    @SignedIn() { signedInDeviceId }: SignedIn,
  ): Promise<ShelfToolResponse> {
    this.usersOwnTab.refuseShared(signedInDeviceId);
    await this.tools.setSchedule(toolId, schedule);
    return this.openTools.response(toolId);
  }

  @Get("data")
  async read(
    @Param(new ContractPipe(toolParams)) { toolId }: z.infer<typeof toolParams>,
  ): Promise<ShelfToolData> {
    return toDataResponse(await this.data.saved(toolId));
  }

  @Get("data/values")
  @Header("Cache-Control", "no-store")
  async download(
    @Param(new ContractPipe(toolParams)) { toolId }: z.infer<typeof toolParams>,
    @SignedIn() { signedInDeviceId }: SignedIn,
  ): Promise<StreamableFile> {
    this.usersOwnTab.refuseShared(signedInDeviceId);
    const { name } = await this.tools.get(toolId);
    return jsonFile(await this.data.valuesJson(toolId), `${name} data.json`);
  }

  @Get("data/copies/:copyId/values")
  @Header("Cache-Control", "no-store")
  async downloadCopy(
    @Param(new ContractPipe(copyParams)) { toolId, copyId }: z.infer<typeof copyParams>,
    @SignedIn() { signedInDeviceId }: SignedIn,
  ): Promise<StreamableFile> {
    this.usersOwnTab.refuseShared(signedInDeviceId);
    const { name } = await this.tools.get(toolId);
    return jsonFile(await this.data.copyJson(toolId, copyId), `${name} data copy.json`);
  }

  @Delete("data")
  @HttpCode(HttpStatus.NO_CONTENT)
  async clear(
    @Param(new ContractPipe(toolParams)) { toolId }: z.infer<typeof toolParams>,
    @SignedIn() { signedInDeviceId }: SignedIn,
  ): Promise<void> {
    this.usersOwnTab.refuseShared(signedInDeviceId);
    await this.tools.clearData(toolId);
  }

  @Post("data/copies/:copyId/bring-back")
  @HttpCode(HttpStatus.NO_CONTENT)
  async bringBack(
    @Param(new ContractPipe(copyParams)) { toolId, copyId }: z.infer<typeof copyParams>,
    @SignedIn() { signedInDeviceId }: SignedIn,
  ): Promise<void> {
    this.usersOwnTab.refuseShared(signedInDeviceId);
    await this.tools.bringBackCopy(toolId, copyId);
  }

  @Post("versions/:version/use-reviewed")
  @HttpCode(HttpStatus.OK)
  async useReviewed(
    @Param(new ContractPipe(versionParams)) { toolId, version }: z.infer<typeof versionParams>,
    @Body(new ContractPipe(useReviewedShelfToolVersionSchema))
    review: z.output<typeof useReviewedShelfToolVersionSchema>,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ShelfToolResponse> {
    this.usersOwnTab.refuseShared(signedIn.signedInDeviceId);
    await this.tools.useReviewed(toolId, version, review, authorOf(signedIn));
    return this.openTools.response(toolId);
  }

  /** Gives nothing, so a shared tab may do it. */
  @Post("versions/:version/keep-unused")
  @HttpCode(HttpStatus.OK)
  async keepUnused(
    @Param(new ContractPipe(versionParams)) { toolId, version }: z.infer<typeof versionParams>,
  ): Promise<ShelfToolResponse> {
    await this.tools.keepUnused(toolId, version);
    return this.openTools.response(toolId);
  }
}

function authorOf(signedIn: SignedIn): ShelfToolAuthor {
  return { kind: "user", user: userOf(signedIn) };
}

function jsonFile(json: string, name: string): StreamableFile {
  return new StreamableFile(Buffer.from(json), {
    type: "application/json",
    disposition: dispositionOf("attachment", name),
  });
}
