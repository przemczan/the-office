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
  UseFilters,
} from "@nestjs/common";
import {
  completeFilesSpaceUploadSchema,
  filesSpaceIdSchema,
  filesSpaceUploadIdSchema,
  filesSpaceUploadPartSchema,
  newFilesSpaceUploadSchema,
  type CompleteFilesSpaceUpload,
  type FilesSpaceId,
  type FilesSpaceUpload as FilesSpaceUploadResponse,
  type FilesSpaceWritten,
  type NewFilesSpaceUpload,
} from "@the-office/contracts";
import type { z } from "zod";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn } from "../../../../platform/http/signed-in-requests.js";
import { uploadedBytes } from "../../../../platform/http/upload-body.js";
import { FilesSpaceUploads } from "../../application/files-space-uploads.js";
import { partCount, UPLOAD_PART_BYTES, type FilesSpaceUpload } from "../../domain/upload.js";
import { FilesSpaceRefusalsFilter } from "./files-space-refusals.filter.js";
import { toEntryResponse } from "./files-space-responses.js";
import { byTheUser } from "./files-spaces.controller.js";

/** The route a part's bytes come on; FilesModule applies `uploadBody` to it. */
export const FILES_SPACE_UPLOAD_PART_ROUTE = "files-spaces/:id/uploads/:uploadId/parts/:part";

type UploadIdParams = z.infer<typeof filesSpaceUploadIdSchema>;
type UploadPartParams = z.infer<typeof filesSpaceUploadPartSchema>;

/**
 * A user's uploads in parts (spec §2.17, "Uploads", "Writing in parts"): begun, sent part by part
 * as `application/octet-stream`, read back to resume, completed or cancelled. No Office action:
 * an Agent saves a file with `save_to_files_space` instead (the write-route register).
 */
@Controller()
@UseFilters(FilesSpaceRefusalsFilter)
export class FilesSpaceUploadsController {
  constructor(private readonly uploads: FilesSpaceUploads) {}

  @Post("files-spaces/:id/uploads")
  @HttpCode(HttpStatus.CREATED)
  async begin(
    @Param(new ContractPipe(filesSpaceIdSchema)) { id }: FilesSpaceId,
    @Body(new ContractPipe(newFilesSpaceUploadSchema)) given: NewFilesSpaceUpload,
    @SignedIn() signedIn: SignedIn,
  ): Promise<FilesSpaceUploadResponse> {
    return toUploadResponse(
      await this.uploads.begin({ filesSpaceId: id, ...given }, byTheUser(signedIn)),
    );
  }

  @Put(FILES_SPACE_UPLOAD_PART_ROUTE)
  async part(
    @Param(new ContractPipe(filesSpaceUploadPartSchema)) { id, uploadId, part }: UploadPartParams,
    @Body() body: unknown,
    @SignedIn() signedIn: SignedIn,
  ): Promise<FilesSpaceUploadResponse> {
    return toUploadResponse(
      await this.uploads.part(
        { filesSpaceId: id, uploadId, part, content: uploadedBytes(body) },
        byTheUser(signedIn),
      ),
    );
  }

  @Get("files-spaces/:id/uploads/:uploadId")
  async read(
    @Param(new ContractPipe(filesSpaceUploadIdSchema)) { id, uploadId }: UploadIdParams,
  ): Promise<FilesSpaceUploadResponse> {
    return toUploadResponse(await this.uploads.get(id, uploadId));
  }

  @Post("files-spaces/:id/uploads/:uploadId/complete")
  @HttpCode(HttpStatus.CREATED)
  async complete(
    @Param(new ContractPipe(filesSpaceUploadIdSchema)) { id, uploadId }: UploadIdParams,
    @Body(new ContractPipe(completeFilesSpaceUploadSchema)) { onClash }: CompleteFilesSpaceUpload,
    @SignedIn() signedIn: SignedIn,
  ): Promise<FilesSpaceWritten> {
    const entry = await this.uploads.complete(id, uploadId, onClash, byTheUser(signedIn));
    return { entry: entry === null ? null : toEntryResponse(entry) };
  }

  @Delete("files-spaces/:id/uploads/:uploadId")
  @HttpCode(HttpStatus.NO_CONTENT)
  async abort(
    @Param(new ContractPipe(filesSpaceUploadIdSchema)) { id, uploadId }: UploadIdParams,
  ): Promise<void> {
    await this.uploads.abort(id, uploadId);
  }
}

function toUploadResponse(upload: FilesSpaceUpload): FilesSpaceUploadResponse {
  return {
    id: upload.id,
    filesSpaceId: upload.filesSpaceId,
    path: upload.path,
    size: upload.size,
    partSize: UPLOAD_PART_BYTES,
    partCount: partCount(upload.size),
    partsReceived: upload.partsReceived,
    expiresAt: upload.expiresAt.toISOString(),
  };
}
