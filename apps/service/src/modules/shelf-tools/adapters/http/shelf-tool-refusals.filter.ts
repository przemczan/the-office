import { Catch, HttpStatus, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common";
import type { ShelfToolRefusal } from "@the-office/contracts";
import type { Response } from "express";
import { ShelfToolNotFound, ShelfToolRefused } from "../../domain/shelf-tool-refused.js";

/** A refused change answers 422 with every reason; a tool that isn't there answers 404. */
@Catch(ShelfToolRefused, ShelfToolNotFound)
export class ShelfToolRefusalsFilter implements ExceptionFilter<
  ShelfToolRefused | ShelfToolNotFound
> {
  catch(error: ShelfToolRefused | ShelfToolNotFound, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof ShelfToolNotFound) {
      response
        .status(HttpStatus.NOT_FOUND)
        .json({ statusCode: HttpStatus.NOT_FOUND, message: error.message });
      return;
    }
    response.status(HttpStatus.UNPROCESSABLE_ENTITY).json({
      statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      message: error.message,
      reasons: [...error.reasons],
    } satisfies ShelfToolRefusal);
  }
}
