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
import { PostgresScoringRunRepository } from "./adapters/postgres/postgres-scoring-run-repository.js";
import { ProjectsExperimentCheckouts } from "./adapters/projects/projects-experiment-checkouts.js";
import { ProjectsExperimentProjects } from "./adapters/projects/projects-experiment-projects.js";
import { ExperimentsGoingOnRegistration } from "./adapters/run-environments/experiments-going-on-registration.js";
import { ExperimentWebEvents } from "./adapters/websocket/experiment-web-events.js";
import { WorkExperimentFireAlarm } from "./adapters/work/work-experiment-fire-alarm.js";
import { NodeWorkstationFolders } from "./adapters/workstation/node-workstation-folders.js";
import { ExperimentLocks } from "./application/experiment-locks.js";
import { ExperimentStarts } from "./application/experiment-starts.js";
import { Experiments } from "./application/experiments.js";
import { FinalCheckFolders } from "./application/final-check-folders.js";
import { FinalChecks } from "./application/final-checks.js";
import { Scorer } from "./application/scorer.js";
import { ExperimentCheckouts } from "./ports/experiment-checkouts.js";
import { ExperimentFireAlarm } from "./ports/experiment-fire-alarm.js";
import { ExperimentPeople } from "./ports/experiment-people.js";
import { ExperimentProjects } from "./ports/experiment-projects.js";
import { ExperimentRepository } from "./ports/experiment-repository.js";
import { FinalCheckRepository } from "./ports/final-check-repository.js";
import { ScoringRunRepository } from "./ports/scoring-run-repository.js";
import { WorkstationFolders } from "./ports/workstation-folders.js";

export interface ExperimentsModuleOptions {
  /**
   * Projects' `ProjectService`, `CommittedFiles`, `ExperimentWorktrees` and `SessionPeople`; Work's
   * `EngineUses` and `FireAlarmService`; Run environments' `ExperimentsGoingOn`;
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
        { provide: ExperimentCheckouts, useClass: ProjectsExperimentCheckouts },
        { provide: ExperimentFireAlarm, useClass: WorkExperimentFireAlarm },
        { provide: ScoringRunRepository, useClass: PostgresScoringRunRepository },
        ExperimentLocks,
        ExperimentOfficeActions,
        ExperimentOfficeTools,
        Experiments,
        ExperimentsGoingOnRegistration,
        ExperimentStarts,
        ExperimentWebEvents,
        FinalCheckFolders,
        FinalChecks,
        OwnExperimentsRegistration,
        Scorer,
      ],
    };
  }
}
