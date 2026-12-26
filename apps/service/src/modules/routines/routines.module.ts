import { Module, type DynamicModule, type ModuleMetadata } from "@nestjs/common";
import { ScheduleModule } from "../../platform/schedule/schedule.module.js";
import { RoutineOfficeActionsController } from "./adapters/http/routine-office-actions.controller.js";
import { RoutinesController } from "./adapters/http/routines.controller.js";
import { RoutineOfficeActions } from "./adapters/office-actions/routine-office-actions.js";
import { RoutineOfficeTools } from "./adapters/office-tools/routine-office-tools.js";
import { PipelineRoutinesRegistration } from "./adapters/pipelines/pipeline-routines-registration.js";
import { PipelinesRoutinePipelines } from "./adapters/pipelines/pipelines-routine-pipelines.js";
import { PostgresRoutineRepository } from "./adapters/postgres/postgres-routine-repository.js";
import { PostgresRoutineRunRepository } from "./adapters/postgres/postgres-routine-run-repository.js";
import { ProjectRoutinesRegistration } from "./adapters/projects/project-routines-registration.js";
import { ProjectsRoutineProjects } from "./adapters/projects/projects-routine-projects.js";
import { RoutineWebEvents } from "./adapters/websocket/routine-web-events.js";
import { WorkRoutineRunTasks } from "./adapters/work/work-routine-run-tasks.js";
import { RoutineClock } from "./application/routine-clock.js";
import { RoutineLocks } from "./application/routine-locks.js";
import { RoutineRunReader } from "./application/routine-run-reader.js";
import { RoutineRuns } from "./application/routine-runs.js";
import { Routines } from "./application/routines.js";
import { RoutinePipelines } from "./ports/routine-pipelines.js";
import { RoutineProjects } from "./ports/routine-projects.js";
import { RoutineRepository } from "./ports/routine-repository.js";
import { RoutineRunRepository } from "./ports/routine-run-repository.js";
import { RoutineRunTasks } from "./ports/routine-run-tasks.js";

export interface RoutinesModuleOptions {
  /**
   * Projects, Work, People with the engine cascade, the Pipeline library and the Engine: Projects'
   * `ProjectService`, `ProjectRoutineLines` and `SessionPeople`; Work's `OfficeLimits`,
   * `DailyCaps`, `RoutineTasks`, `RoutineTaskStandings` and `TaskService`; People's `Duties`,
   * `RoleCards` and `EngineCascade`; the library's `PipelineLibrary` and `PipelineRoutines`; the
   * Engine's `OfficeToolRegistry` and `UsageWindowsNow`.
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
        { provide: RoutineRunRepository, useClass: PostgresRoutineRunRepository },
        { provide: RoutineRunTasks, useClass: WorkRoutineRunTasks },
        PipelineRoutinesRegistration,
        ProjectRoutinesRegistration,
        RoutineClock,
        RoutineLocks,
        RoutineOfficeActions,
        RoutineOfficeTools,
        RoutineRunReader,
        RoutineRuns,
        RoutineWebEvents,
        Routines,
      ],
      exports: [RoutineClock],
    };
  }
}
