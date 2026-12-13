import { Catch, HttpStatus, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common";
import type { WorkRefusal } from "@the-office/contracts";
import type { Response } from "express";
import { ProjectNotFound } from "../../../projects/index.js";
import { AttachmentNotFound } from "../../domain/attachment-not-found.js";
import { AttachmentRefused } from "../../domain/attachment-refused.js";
import { FireAlarmRefused } from "../../domain/fire-alarm-refused.js";
import { IdeaNotFound } from "../../domain/idea-not-found.js";
import { IdeaRefused } from "../../domain/idea-refused.js";
import { InitiativeNotFound } from "../../domain/initiative-not-found.js";
import { InitiativeRefused } from "../../domain/initiative-refused.js";
import { SavedDropReasonNotFound } from "../../domain/saved-drop-reason-not-found.js";
import { SavedDropReasonRefused } from "../../domain/saved-drop-reason-refused.js";
import { SavedViewNotFound } from "../../domain/saved-view-not-found.js";
import { SavedViewRefused } from "../../domain/saved-view-refused.js";
import { TaskNotFound } from "../../domain/task-not-found.js";
import { TaskRefused } from "../../domain/task-refused.js";
import { RoadmapNotFound, RoadmapRefused } from "../../domain/roadmap.js";
import { WaitRefused } from "../../domain/waits-for.js";

type WorkRefused =
  | IdeaRefused
  | InitiativeRefused
  | TaskRefused
  | WaitRefused
  | RoadmapRefused
  | AttachmentRefused
  | SavedViewRefused
  | SavedDropReasonRefused
  | FireAlarmRefused;
type WorkNotFound =
  | IdeaNotFound
  | InitiativeNotFound
  | TaskNotFound
  | RoadmapNotFound
  | AttachmentNotFound
  | SavedViewNotFound
  | SavedDropReasonNotFound
  | ProjectNotFound;

/** Answers Work's own refusals as Nest answers its errors, with `message` for the web. */
@Catch(
  IdeaRefused,
  InitiativeRefused,
  TaskRefused,
  WaitRefused,
  RoadmapRefused,
  AttachmentRefused,
  SavedViewRefused,
  SavedDropReasonRefused,
  FireAlarmRefused,
  IdeaNotFound,
  InitiativeNotFound,
  TaskNotFound,
  RoadmapNotFound,
  AttachmentNotFound,
  SavedViewNotFound,
  SavedDropReasonNotFound,
  ProjectNotFound,
)
export class WorkRefusalsFilter implements ExceptionFilter<WorkRefused | WorkNotFound> {
  catch(error: WorkRefused | WorkNotFound, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (!("reasons" in error)) {
      response.status(HttpStatus.NOT_FOUND).json({
        statusCode: HttpStatus.NOT_FOUND,
        message: error.message,
      });
      return;
    }
    const refusal: WorkRefusal = {
      statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      message: error.message,
      reasons: [...error.reasons],
    };
    response.status(refusal.statusCode).json(refusal);
  }
}
