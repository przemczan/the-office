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
import { PostgresTryRepository } from "./adapters/postgres/postgres-try-repository.js";
import { ProjectsExperimentCheckouts } from "./adapters/projects/projects-experiment-checkouts.js";
import { ProjectsFinalCheckCheckouts } from "./adapters/projects/projects-final-check-checkouts.js";
import { ProjectsExperimentProjects } from "./adapters/projects/projects-experiment-projects.js";
import { ExperimentsGoingOnRegistration } from "./adapters/run-environments/experiments-going-on-registration.js";
import { ExperimentWebEvents } from "./adapters/websocket/experiment-web-events.js";
import { WorkExperimentFireAlarm } from "./adapters/work/work-experiment-fire-alarm.js";
import { WorkExperimentRoom } from "./adapters/work/work-experiment-room.js";
import { WorkExperimentTasks } from "./adapters/work/work-experiment-tasks.js";
import { WorkExperimentUsageCaps } from "./adapters/work/work-experiment-usage-caps.js";
import { NodeWorkstationFolders } from "./adapters/workstation/node-workstation-folders.js";
import { StageThreadsExperimentAgents } from "./adapters/conversations/stage-threads-experiment-agents.js";
import { TryOfficeTools } from "./adapters/office-tools/try-office-tools.js";
import { ExperimentsPromptTemplates } from "./adapters/prompt-templates/experiments-prompt-templates.js";
import { ChangeableFiles } from "./application/changeable-files.js";
import { ExperimentLocks } from "./application/experiment-locks.js";
import { RunOutputs } from "./application/run-outputs.js";
import { RunningExperiments } from "./application/running-experiments.js";
import { RunningFinalChecks } from "./application/running-final-checks.js";
import { Experiments } from "./application/experiments.js";
import { FinalCheckFolders } from "./application/final-check-folders.js";
import { FinalChecks } from "./application/final-checks.js";
import { StartScoring } from "./application/start-scoring.js";
import { Tries } from "./application/tries.js";
import { TryBriefs } from "./application/try-briefs.js";
import { TryMaking } from "./application/try-making.js";
import { TryReads } from "./application/try-reads.js";
import { TryScoring } from "./application/try-scoring.js";
import { TryTasks } from "./application/try-tasks.js";
import { ExperimentMoves } from "./application/experiment-moves.js";
import { ExperimentTurns } from "./application/experiment-turns.js";
import { UsageHolds } from "./application/usage-holds.js";
import { Scorer } from "./application/scorer.js";
import { ExperimentCheckouts } from "./ports/experiment-checkouts.js";
import { ExperimentFireAlarm } from "./ports/experiment-fire-alarm.js";
import { ExperimentPeople } from "./ports/experiment-people.js";
import { ExperimentProjects } from "./ports/experiment-projects.js";
import { ExperimentRoom } from "./ports/experiment-room.js";
import { ExperimentTasks } from "./ports/experiment-tasks.js";
import { ExperimentUsageCaps } from "./ports/experiment-usage-caps.js";
import { ExperimentRepository } from "./ports/experiment-repository.js";
import { FinalCheckCheckouts } from "./ports/final-check-checkouts.js";
import { FinalCheckRepository } from "./ports/final-check-repository.js";
import { ScoringRunRepository } from "./ports/scoring-run-repository.js";
import { ExperimentAgents } from "./ports/experiment-agents.js";
import { TryRepository } from "./ports/try-repository.js";
import { WorkstationFolders } from "./ports/workstation-folders.js";

export interface ExperimentsModuleOptions {
  /**
   * Projects' `ProjectService`, `CommittedFiles`, `ExperimentWorktrees`, `FinalCheckCheckouts` and `SessionPeople`; Work's
   * `EngineUses`, `FireAlarmService`, `FreeDesks`, `OwnCapHolds` and `TaskService`; Run
   * environments' `ExperimentsGoingOn` and `RunEnvironmentRoom`;
   * Conversations' `WorkRecords`, `StageThreads`, `SessionThreads`, `ExperimentThreadRemoval` and
   * `ContextPolicySettingsService`; Prompt templates' `PromptTemplates` and `PromptTemplateCatalog`; People's `RoleCards` and `EngineCascade`; the Engine's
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
        { provide: FinalCheckCheckouts, useClass: ProjectsFinalCheckCheckouts },
        { provide: ExperimentFireAlarm, useClass: WorkExperimentFireAlarm },
        { provide: ScoringRunRepository, useClass: PostgresScoringRunRepository },
        { provide: TryRepository, useClass: PostgresTryRepository },
        { provide: ExperimentAgents, useClass: StageThreadsExperimentAgents },
        { provide: ExperimentRoom, useClass: WorkExperimentRoom },
        { provide: ExperimentTasks, useClass: WorkExperimentTasks },
        { provide: ExperimentUsageCaps, useClass: WorkExperimentUsageCaps },
        ChangeableFiles,
        ExperimentLocks,
        ExperimentMoves,
        ExperimentOfficeActions,
        ExperimentOfficeTools,
        Experiments,
        ExperimentTurns,
        ExperimentsGoingOnRegistration,
        RunningExperiments,
        RunningFinalChecks,
        RunOutputs,
        ExperimentsPromptTemplates,
        ExperimentWebEvents,
        FinalCheckFolders,
        FinalChecks,
        OwnExperimentsRegistration,
        Scorer,
        StartScoring,
        Tries,
        TryBriefs,
        TryMaking,
        TryOfficeTools,
        TryReads,
        TryScoring,
        TryTasks,
        UsageHolds,
      ],
    };
  }
}
