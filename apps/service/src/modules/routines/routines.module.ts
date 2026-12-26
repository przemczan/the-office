import { Module, type DynamicModule, type ModuleMetadata } from "@nestjs/common";
import { ScheduleModule } from "../../platform/schedule/schedule.module.js";
import { RoutineOfficeActionsController } from "./adapters/http/routine-office-actions.controller.js";
import { RoutinesController } from "./adapters/http/routines.controller.js";
import { RoutineOfficeActions } from "./adapters/office-actions/routine-office-actions.js";
import { RoutineOfficeTools } from "./adapters/office-tools/routine-office-tools.js";
import { PipelineRoutinesRegistration } from "./adapters/pipelines/pipeline-routines-registration.js";
import { PipelinesRoutinePipelines } from "./adapters/pipelines/pipelines-routine-pipelines.js";
import { PostgresRoutineRepository } from "./adapters/postgres/postgres-routine-repository.js";
import { ProjectRoutinesRegistration } from "./adapters/projects/project-routines-registration.js";
import { ProjectsRoutineProjects } from "./adapters/projects/projects-routine-projects.js";
import { RoutineWebEvents } from "./adapters/websocket/routine-web-events.js";
import { Routines } from "./application/routines.js";
import { RoutinePipelines } from "./ports/routine-pipelines.js";
import { RoutineProjects } from "./ports/routine-projects.js";
import { RoutineRepository } from "./ports/routine-repository.js";

export interface RoutinesModuleOptions {
  /**
   * Projects, Work, People with the engine cascade, the Pipeline library and the Engine: Projects'
   * `ProjectService`, `ProjectRoutineLines` and `SessionPeople`; Work's `OfficeLimits` and
   * `DailyCaps`; People's `Duties`, `RoleCards` and `EngineCascade`; the library's
   * `PipelineLibrary` and `PipelineRoutines`; the Engine's `OfficeToolRegistry` and
   * `UsageWindowsNow`.
   */
  readonly imports: NonNullable<ModuleMetadata["imports"]>;
}

@Module({})
export class RoutinesModule {
  static register({ imports }: RoutinesModuleOptions): DynamicModule {
    return {
      module: RoutinesModule,
      imports: [...imports, ScheduleModule],
      controllers: [RoutinesController, RoutineOfficeActionsController],
      providers: [
        { provide: RoutineRepository, useClass: PostgresRoutineRepository },
        { provide: RoutineProjects, useClass: ProjectsRoutineProjects },
        { provide: RoutinePipelines, useClass: PipelinesRoutinePipelines },
        PipelineRoutinesRegistration,
        ProjectRoutinesRegistration,
        RoutineOfficeActions,
        RoutineOfficeTools,
        RoutineWebEvents,
        Routines,
      ],
    };
  }
}
