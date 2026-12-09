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
  UseFilters,
} from "@nestjs/common";
import {
  filesSpaceBinDeletionsSchema,
  filesSpaceEntryIdSchema,
  filesSpaceIdSchema,
  filesSpaceNarrowingQuerySchema,
  type FilesSpaceBinDeletions,
  type FilesSpaceBinPage,
  type FilesSpaceEntryId,
  type FilesSpaceEntryPage,
  type FilesSpaceId,
  type FilesSpaceNarrowingQuery,
} from "@the-office/contracts";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn } from "../../../../platform/http/signed-in-requests.js";
import { FilesSpaceBin } from "../../application/files-space-bin.js";
import { toBinPageResponse, toVersionResponse } from "./files-space-bin-responses.js";
import { FilesSpaceRefusalsFilter } from "./files-space-refusals.filter.js";
import { toEntryResponse } from "./files-space-responses.js";
import { byTheUser } from "./files-spaces.controller.js";

/**
 * The bin (spec §2.17, "The bin", "Versions"): reading it and a file's page with its versions, and
 * emptying it and deleting from it for good, the users' alone (the write-route register). Delete
 * into it and restore from it are Office actions (`FilesSpaceOfficeActionsController`).
 */
@Controller("files-spaces/:id")
@UseFilters(FilesSpaceRefusalsFilter)
export class FilesSpaceBinController {
  constructor(private readonly bin: FilesSpaceBin) {}

  @Get("bin")
  async page(
    @Param(new ContractPipe(filesSpaceIdSchema)) { id }: FilesSpaceId,
    @Query(new ContractPipe(filesSpaceNarrowingQuerySchema))
    { folderId, entryId, after }: FilesSpaceNarrowingQuery,
  ): Promise<FilesSpaceBinPage> {
    return toBinPageResponse(
      await this.bin.page(
        id,
        { ...(folderId !== undefined && { folderId }), ...(entryId !== undefined && { entryId }) },
        after,
      ),
    );
  }

  /** Emptying the bin, the users' alone (spec §2.17, "Who may do what"). */
  @Delete("bin")
  @HttpCode(HttpStatus.NO_CONTENT)
  async empty(
    @Param(new ContractPipe(filesSpaceIdSchema)) { id }: FilesSpaceId,
    @SignedIn() signedIn: SignedIn,
  ): Promise<void> {
    await this.bin.empty(id, byTheUser(signedIn));
  }

  /** Deleting chosen items from the bin for good, the users' alone. */
  @Post("bin/deletions")
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteForGood(
    @Param(new ContractPipe(filesSpaceIdSchema)) { id }: FilesSpaceId,
    @Body(new ContractPipe(filesSpaceBinDeletionsSchema)) { binItemIds }: FilesSpaceBinDeletions,
    @SignedIn() signedIn: SignedIn,
  ): Promise<void> {
    await this.bin.deleteForGood(id, binItemIds, byTheUser(signedIn));
  }

  /** A file's or folder's page, with a file's versions newest first. */
  @Get("entries/:entryId")
  async entry(
    @Param(new ContractPipe(filesSpaceEntryIdSchema)) { id, entryId }: FilesSpaceEntryId,
  ): Promise<FilesSpaceEntryPage> {
    const { entry, ancestors, versions } = await this.bin.entryPage(id, entryId);
    return {
      entry: toEntryResponse(entry),
      ancestors: ancestors.map(toEntryResponse),
      versions: versions.map(toVersionResponse),
    };
  }
}
