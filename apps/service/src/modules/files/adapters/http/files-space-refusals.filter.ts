import { Catch, HttpStatus, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common";
import type { Response } from "express";
import {
  FilesSpaceChangedSinceRead,
  FilesSpaceFull,
  FilesSpaceNameTaken,
  FilesSpaceNotFound,
  FilesSpaceRefused,
} from "../../domain/files-space-refused.js";
import { StorageFailure, type StorageFailureKind } from "../../domain/storage-failure.js";

type FilesSpaceRefusal = FilesSpaceRefused | FilesSpaceNotFound | StorageFailure;

/** A storage's failure by its kind: what wasn't there, what was, and the storage's own trouble. */
const STORAGE_FAILURE_STATUS: Readonly<Record<StorageFailureKind, HttpStatus>> = {
  "not-found": HttpStatus.NOT_FOUND,
  "already-there": HttpStatus.CONFLICT,
  full: HttpStatus.INSUFFICIENT_STORAGE,
  "not-allowed": HttpStatus.BAD_GATEWAY,
  unreachable: HttpStatus.BAD_GATEWAY,
  "refused-by-the-storage": HttpStatus.BAD_GATEWAY,
};

/**
 * A name already there and a change since the writer read the file answer 409, with `kind` and the
 * path, so the web asks Replace, Keep both or Skip, or reads the file again; a full storage 507.
 * Any other refused change answers 422 with every reason, joined into `message` for the web's toast; no
 * such Files space, file or folder answers 404; a storage's failure answers by its kind, its
 * message naming the Files space (spec §2.17, "Connection check"), never a credential.
 */
@Catch(FilesSpaceRefused, FilesSpaceNotFound, StorageFailure)
export class FilesSpaceRefusalsFilter implements ExceptionFilter<FilesSpaceRefusal> {
  catch(error: FilesSpaceRefusal, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof FilesSpaceNotFound) {
      response.status(HttpStatus.NOT_FOUND).json({
        statusCode: HttpStatus.NOT_FOUND,
        message: error.message,
      });
      return;
    }
    if (error instanceof FilesSpaceNameTaken || error instanceof FilesSpaceChangedSinceRead) {
      response.status(HttpStatus.CONFLICT).json({
        statusCode: HttpStatus.CONFLICT,
        message: error.message,
        kind: error instanceof FilesSpaceNameTaken ? "name-already-there" : "changed-since-read",
        path: error.path,
      });
      return;
    }
    if (error instanceof FilesSpaceFull) {
      response.status(HttpStatus.INSUFFICIENT_STORAGE).json({
        statusCode: HttpStatus.INSUFFICIENT_STORAGE,
        message: error.message,
        kind: "full",
      });
      return;
    }
    if (error instanceof StorageFailure) {
      const statusCode = STORAGE_FAILURE_STATUS[error.kind];
      response.status(statusCode).json({ statusCode, message: error.message, kind: error.kind });
      return;
    }
    response.status(HttpStatus.UNPROCESSABLE_ENTITY).json({
      statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      message: error.message,
      reasons: [...error.reasons],
    });
  }
}
