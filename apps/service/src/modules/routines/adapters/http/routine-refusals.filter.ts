import { Catch, HttpStatus, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common";
import type { RoutineRefusal } from "@the-office/contracts";
import type { Response } from "express";
import { ProjectNotFound } from "../../../projects/index.js";
import { RoutineNotFound } from "../../domain/routine-not-found.js";
import { RoutineRefused } from "../../domain/routine-refused.js";

type RoutinesRefusal = RoutineRefused | RoutineNotFound | ProjectNotFound;

/** A refused save, confirmation or switch answers 422 with every reason; no such record 404. */
@Catch(RoutineRefused, RoutineNotFound, ProjectNotFound)
export class RoutineRefusalsFilter implements ExceptionFilter<RoutinesRefusal> {
  catch(error: RoutinesRefusal, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (!(error instanceof RoutineRefused)) {
      response.status(HttpStatus.NOT_FOUND).json({
        statusCode: HttpStatus.NOT_FOUND,
        message: error.message,
      });
      return;
    }
    const refusal: RoutineRefusal = {
      statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      message: error.message,
      reasons: [...error.reasons],
    };
    response.status(refusal.statusCode).json(refusal);
  }
}
