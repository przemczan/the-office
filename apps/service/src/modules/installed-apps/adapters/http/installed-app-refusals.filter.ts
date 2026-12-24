import { Catch, HttpStatus, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common";
import type { Response } from "express";
import {
  InstalledAppNotFound,
  InstalledAppRefused,
  ProjectNotFound,
} from "../../domain/installed-app-refused.js";
import { ServerNotFound } from "../../domain/server-refused.js";

type Refusal = InstalledAppRefused | InstalledAppNotFound | ProjectNotFound | ServerNotFound;

/** A refused change or run answers 422 with every reason; an app, Project or Server not there 404. */
@Catch(InstalledAppRefused, InstalledAppNotFound, ProjectNotFound, ServerNotFound)
export class InstalledAppRefusalsFilter implements ExceptionFilter<Refusal> {
  catch(error: Refusal, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof InstalledAppRefused) {
      response.status(HttpStatus.UNPROCESSABLE_ENTITY).json({
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        message: error.message,
        reasons: [...error.reasons],
      });
      return;
    }
    response
      .status(HttpStatus.NOT_FOUND)
      .json({ statusCode: HttpStatus.NOT_FOUND, message: error.message });
  }
}
