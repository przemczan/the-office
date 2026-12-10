import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  UseFilters,
} from "@nestjs/common";
import {
  filesSpaceFolderQuerySchema,
  filesSpaceIdSchema,
  filesSpaceStorageChangeSchema,
  newFilesSpaceSchema,
  type FilesSpace,
  type FilesSpaceFolderPage,
  type FilesSpaceFolderQuery,
  type FilesSpaceId,
  type FilesSpaceList,
  type FilesSpaceStorageChange,
  type NewFilesSpace,
} from "@the-office/contracts";
import { z } from "zod";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { FilesSpaceIndex } from "../../application/files-space-index.js";
import { FilesSpaces } from "../../application/files-spaces.js";
import { ProjectSpaces } from "../../application/project-spaces.js";
import type { FilesSpace as FilesSpaceRecord } from "../../domain/files-space.js";
import type { MadeBy } from "../../domain/files-space-events.js";
import { FilesSpaceRefusalsFilter } from "./files-space-refusals.filter.js";
import {
  toFilesSpaceResponse,
  toFolderPageResponse,
  toNewFilesSpaceGiven,
  toStorageChangeGiven,
} from "./files-space-responses.js";

/** A folder of a Files space by its entry's id, or `root` for its root folder. */
const folderParamsSchema = filesSpaceIdSchema.extend({
  folderId: z.union([z.literal("root"), z.uuid()]),
});
type FolderParams = z.infer<typeof folderParamsSchema>;

/** A user's own change, as Files records who made it. */
export function byTheUser(signedIn: SignedIn): MadeBy {
  return { author: { kind: "user", user: userOf(signedIn) }, askedBy: null };
}

/**
 * The Files spaces (spec §2.17): reading them and a folder's page, and adding, removing and Try
 * again, which are the users' alone or no action (the write-route register). Rescan is an Office
 * action (`FilesSpaceOfficeActionsController`).
 */
@Controller("files-spaces")
@UseFilters(FilesSpaceRefusalsFilter)
export class FilesSpacesController {
  constructor(
    private readonly filesSpaces: FilesSpaces,
    private readonly index: FilesSpaceIndex,
    private readonly projectSpaces: ProjectSpaces,
  ) {}

  @Get()
  async list(): Promise<FilesSpaceList> {
    const named = await this.projectSpaces.named();
    const filesSpaces = await this.filesSpaces.list();
    const copies = await this.filesSpaces.newestCopies(filesSpaces.map(({ id }) => id));
    return filesSpaces.map((filesSpace) =>
      toFilesSpaceResponse(filesSpace, named.get(filesSpace.id) ?? [], copies.get(filesSpace.id)),
    );
  }

  @Get(":id")
  async read(
    @Param(new ContractPipe(filesSpaceIdSchema)) { id }: FilesSpaceId,
  ): Promise<FilesSpace> {
    return this.respond(await this.filesSpaces.get(id));
  }

  /** A page of a folder; `root` names the Files space's root folder, whose id the web doesn't know. */
  @Get(":id/folders/:folderId")
  async folder(
    @Param(new ContractPipe(folderParamsSchema)) { id, folderId }: FolderParams,
    @Query(new ContractPipe(filesSpaceFolderQuerySchema)) { after }: FilesSpaceFolderQuery,
  ): Promise<FilesSpaceFolderPage> {
    return toFolderPageResponse(
      await this.index.folderPage(id, folderId === "root" ? null : folderId, after),
    );
  }

  /** Adding a Files space, the users' alone (spec §2.17, "Who may do what"). */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async add(
    @Body(new ContractPipe(newFilesSpaceSchema)) given: NewFilesSpace,
    @SignedIn() signedIn: SignedIn,
  ): Promise<FilesSpace> {
    return this.respond(
      await this.filesSpaces.add(toNewFilesSpaceGiven(given), byTheUser(signedIn)),
    );
  }

  /**
   * Changing a Files space's storage, the user's alone (spec §6, "The user's alone"): its
   * credentials and sign-in settings, or its place or root folder, copying the files there or using
   * what is there; answers the Files space once the new place passes the connection check.
   */
  @Put(":id/storage")
  async changeStorage(
    @Param(new ContractPipe(filesSpaceIdSchema)) { id }: FilesSpaceId,
    @Body(new ContractPipe(filesSpaceStorageChangeSchema)) given: FilesSpaceStorageChange,
    @SignedIn() signedIn: SignedIn,
  ): Promise<FilesSpace> {
    return this.respond(
      await this.filesSpaces.changeStorage(id, toStorageChangeGiven(given), byTheUser(signedIn)),
    );
  }

  /**
   * Cancel (spec §2.17, "The copy"), the users' alone as the storage change it started: answers the
   * Files space once its copy has ended, on its old place and writable.
   */
  @Post(":id/copy/cancel")
  @HttpCode(HttpStatus.OK)
  async cancelCopy(
    @Param(new ContractPipe(filesSpaceIdSchema)) { id }: FilesSpaceId,
  ): Promise<FilesSpace> {
    return this.respond(await this.filesSpaces.cancelCopy(id));
  }

  /** Removing a Files space, the users' alone: The Office forgets it; its files stay. */
  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param(new ContractPipe(filesSpaceIdSchema)) { id }: FilesSpaceId,
    @SignedIn() signedIn: SignedIn,
  ): Promise<void> {
    await this.filesSpaces.remove(id, byTheUser(signedIn));
  }

  /** Try again (spec §2.17, "Connection check"): answers the Files space, reachable again. */
  @Post(":id/connection-check")
  @HttpCode(HttpStatus.OK)
  async tryAgain(
    @Param(new ContractPipe(filesSpaceIdSchema)) { id }: FilesSpaceId,
  ): Promise<FilesSpace> {
    return this.respond(await this.filesSpaces.tryAgain(id));
  }

  private async respond(filesSpace: FilesSpaceRecord): Promise<FilesSpace> {
    return toFilesSpaceResponse(
      filesSpace,
      await this.projectSpaces.namedIn(filesSpace.id),
      (await this.filesSpaces.newestCopies([filesSpace.id])).get(filesSpace.id),
    );
  }
}
