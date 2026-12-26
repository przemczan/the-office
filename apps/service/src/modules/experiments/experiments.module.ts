import { Module, type DynamicModule, type ModuleMetadata } from "@nestjs/common";
import { ScheduleModule } from "../../platform/schedule/schedule.module.js";
import { OwnExperimentsRegistration } from "./adapters/conversations/own-experiments-registration.js";
import { ExperimentOfficeActionsController } from "./adapters/http/experiment-office-actions.controller.js";
import { ExperimentsController } from "./adapters/http/experiments.controller.js";
import { ExperimentOfficeActions } from "./adapters/office-actions/experiment-office-actions.js";
import { ExperimentOfficeTools } from "./adapters/office-tools/experiment-office-tools.js";
import { PeopleExperimentPeople } from "./adapters/people/people-experiment-people.js";
import { PostgresExperimentRepository } from "./adapters/postgres/postgres-experiment-repository.js";
import { PostgresFinalCheckRepository } from "./adapters/postgres/postgres-final-check-repository.js";
import { ProjectsExperimentProjects } from "./adapters/projects/projects-experiment-projects.js";
import { ExperimentWebEvents } from "./adapters/websocket/experiment-web-events.js";
import { NodeWorkstationFolders } from "./adapters/workstation/node-workstation-folders.js";
import { ExperimentLocks } from "./application/experiment-locks.js";
import { Experiments } from "./application/experiments.js";
import { FinalCheckFolders } from "./application/final-check-folders.js";
import { FinalChecks } from "./application/final-checks.js";
import { ExperimentPeople } from "./ports/experiment-people.js";
import { ExperimentProjects } from "./ports/experiment-projects.js";
import { ExperimentRepository } from "./ports/experiment-repository.js";
import { FinalCheckRepository } from "./ports/final-check-repository.js";
import { WorkstationFolders } from "./ports/workstation-folders.js";

export interface ExperimentsModuleOptions {
  /**
   * Projects' `ProjectService`, `CommittedFiles` and `SessionPeople`; Work's `EngineUses`;
   * Conversations' `WorkRecords`; People's `RoleCards` and `EngineCascade`; the Engine's
   * `OfficeToolRegistry` and `RefusedFolders`.
   */
  readonly imports: NonNullable<ModuleMetadata["imports"]>;
}

@Module({})
export class ExperimentsModule {
  static register({ imports }: ExperimentsModuleOptions): DynamicModule {
    return {
      module: ExperimentsModule,
      imports: [...imports, ScheduleModule],
      controllers: [ExperimentsController, ExperimentOfficeActionsController],
      providers: [
        { provide: ExperimentRepository, useClass: PostgresExperimentRepository },
        { provide: FinalCheckRepository, useClass: PostgresFinalCheckRepository },
        { provide: ExperimentProjects, useClass: ProjectsExperimentProjects },
        { provide: ExperimentPeople, useClass: PeopleExperimentPeople },
        { provide: WorkstationFolders, useClass: NodeWorkstationFolders },
        ExperimentLocks,
        ExperimentOfficeActions,
        ExperimentOfficeTools,
        Experiments,
        ExperimentWebEvents,
        FinalCheckFolders,
        FinalChecks,
        OwnExperimentsRegistration,
      ],
    };
  }
}
