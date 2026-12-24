import { Catch, HttpStatus, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common";
import type { Response } from "express";
import { ServerNotFound, ServerRefused } from "../../domain/server-refused.js";

/** A refused change answers 422 with every reason; no such Server answers 404. */
@Catch(ServerRefused, ServerNotFound)
export class ServerRefusalsFilter implements ExceptionFilter<ServerRefused | ServerNotFound> {
  catch(error: ServerRefused | ServerNotFound, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof ServerNotFound) {
      response
        .status(HttpStatus.NOT_FOUND)
        .json({ statusCode: HttpStatus.NOT_FOUND, message: error.message });
      return;
    }
    response.status(HttpStatus.UNPROCESSABLE_ENTITY).json({
      statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      message: error.message,
      reasons: [...error.reasons],
    });
  }
}
