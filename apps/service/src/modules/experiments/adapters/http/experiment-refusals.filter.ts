import { Catch, HttpStatus, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common";
import type { ExperimentRefusal } from "@the-office/contracts";
import type { Response } from "express";
import { ProjectNotFound } from "../../../projects/index.js";
import { ExperimentNotFound } from "../../domain/experiment-not-found.js";
import { ExperimentRefused } from "../../domain/experiment-refused.js";
import { TryNotFound } from "../../domain/try-not-found.js";

type Refusal = ExperimentRefused | ExperimentNotFound | ProjectNotFound | TryNotFound;

/** What can't work answers 422 with every reason; no such record 404. */
@Catch(ExperimentRefused, ExperimentNotFound, ProjectNotFound, TryNotFound)
export class ExperimentRefusalsFilter implements ExceptionFilter<Refusal> {
  catch(error: Refusal, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (!(error instanceof ExperimentRefused)) {
      const statusCode = HttpStatus.NOT_FOUND;
      response.status(statusCode).json({ statusCode, message: error.message });
      return;
    }
    const refusal: ExperimentRefusal = {
      statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      message: error.message,
      reasons: [...error.reasons],
      problems: [...error.problems],
    };
    response.status(refusal.statusCode).json(refusal);
  }
}
