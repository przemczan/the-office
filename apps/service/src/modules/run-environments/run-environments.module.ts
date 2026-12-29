import { availableParallelism } from "node:os";
import { Module, type DynamicModule, type ModuleMetadata, type Type } from "@nestjs/common";
import { currentOperatingSystem } from "../../platform/os/current-operating-system.js";
import { ScheduleModule } from "../../platform/schedule/schedule.module.js";
import { BusyWorkModule } from "../busy-work/index.js";
import { ComposeCommandLine } from "./adapters/compose/compose-command-line.js";
import { ProjectRunEnvironmentsController } from "./adapters/http/project-run-environments.controller.js";
import { EngineModule } from "../engine/index.js";
import { ProjectBuildCacheController } from "./adapters/http/project-build-cache.controller.js";
import { ProjectSharedCacheController } from "./adapters/http/project-shared-cache.controller.js";
import { RunEnvironmentOfficeActionsController } from "./adapters/http/run-environment-office-actions.controller.js";
import { RunEnvironmentOfficeActions } from "./adapters/office-actions/run-environment-office-actions.js";
import { RunEnvironmentOfficeLimitsController } from "./adapters/http/run-environment-office-limits.controller.js";
import { ProjectsRepositoryFiles } from "./adapters/projects/projects-repository-files.js";
import { ProjectsSettings } from "./adapters/projects/projects-settings.js";
import { ProjectsDevcontainerServicesRegistration } from "./adapters/projects/projects-devcontainer-services-registration.js";
import { ProjectsRunEnvironmentSwitchRegistration } from "./adapters/projects/projects-run-environment-switch-registration.js";
import { ProjectsSetUpRegistration } from "./adapters/projects/projects-set-up-registration.js";
import { ProjectsTaskRunEnvironments } from "./adapters/projects/projects-task-run-environments.js";
import { ProjectsKnownProjects } from "./adapters/projects/projects-known-projects.js";
import { ProjectsSharedCacheSources } from "./adapters/projects/projects-shared-cache-sources.js";
import { WorkFireAlarmSignals } from "./adapters/work/work-fire-alarm-signals.js";
import { WorkSetUpTasks } from "./adapters/work/work-set-up-tasks.js";
import { PostgresSharedCacheRepository } from "./adapters/postgres/postgres-shared-cache-repository.js";
import { PostgresRunEnvironmentSettings } from "./adapters/postgres/postgres-run-environment-settings.js";
import { RunEnvironmentWebEvents } from "./adapters/websocket/run-environment-web-events.js";
import { BuildCaches } from "./application/build-caches.js";
import { DeviceHelperFiles, DeviceHelperSource } from "./application/device-helper-files.js";
import { HostCores } from "./application/host-cores.js";
import {
  HostedServiceReadiness,
  type HostedServiceReadinessOptions,
} from "./application/hosted-service-readiness.js";
import { ActionRunEnvironments } from "./application/action-run-environments.js";
import { HostedServices } from "./application/hosted-services.js";
import { PairingEnvironments } from "./application/pairing-environments.js";
import { ProjectRunEnvironments } from "./application/project-run-environments.js";
import { ExperimentsGoingOn } from "./application/experiments-going-on.js";
import { RunEnvironmentCommandVariables } from "./application/run-environment-command-variables.js";
import { RunEnvironmentDefinitions } from "./application/run-environment-definitions.js";
import { RunEnvironmentOfficeLimits } from "./application/run-environment-office-limits.js";
import { RunEnvironmentFolders } from "./application/run-environment-folders.js";
import { RunEnvironmentImages } from "./application/run-environment-images.js";
import { RunEnvironmentRoom } from "./application/run-environment-room.js";
import { RunEnvironmentSlots } from "./application/run-environment-slots.js";
import { RunEnvironments } from "./application/run-environments.js";
import { ServiceOwner, serviceOwnerOf } from "./application/service-owner.js";
import { SharedCacheCopies } from "./application/shared-cache-copies.js";
import { SharedCacheFills } from "./application/shared-cache-fills.js";
import type { FileOwnerIds } from "./domain/run-environment.js";
import { ContainerRuntime } from "./ports/container-runtime.js";
import { FireAlarmSignals } from "./ports/fire-alarm-signals.js";
import { KnownPeople } from "./ports/known-people.js";
import { KnownProjects } from "./ports/known-projects.js";
import { KnownTasks } from "./ports/known-tasks.js";
import { ProjectSettings } from "./ports/project-settings.js";
import { RepositoryFiles } from "./ports/repository-files.js";
import { RunEnvironmentSettings } from "./ports/run-environment-settings.js";
import { SetUpTasks } from "./ports/set-up-tasks.js";
import { SharedCacheSources } from "./ports/shared-cache-sources.js";
import { SharedCacheRepository } from "./ports/shared-cache-repository.js";

export interface RunEnvironmentsModuleOptions {
  /**
   * The modules that provide `knownTasks`, and Projects and Work, whose `ProjectService`,
   * `CommittedFiles` and `RunEnvironmentSetUps` the Project's Run environment setting goes through,
   * and the one that provides `knownPeople`.
   */
  readonly imports: NonNullable<ModuleMetadata["imports"]>;
  readonly knownTasks: Type<KnownTasks>;
  readonly knownPeople: Type<KnownPeople>;
  /** The container runtime; the compose CLI unless a test gives a scripted one. */
  readonly containerRuntime?: ContainerRuntime;
  /** This computer's cores, which Automatic follows; `os.availableParallelism()` unless a test gives them. */
  readonly hostCores?: number;
  /**
   * The user and group checks' files are handed back to; the operating system's file owner unless
   * a test gives one, none for root.
   */
  readonly serviceOwner?: FileOwnerIds;
  /**
   * How long a Hosted Test instance's app may take to answer, and how it is tried: a TCP connect
   * to 127.0.0.1 for up to 120 s unless a test gives its own.
   */
  readonly hostedServiceReadiness?: HostedServiceReadinessOptions;
  /**
   * The folder The Office device helper's build is in (`tools/device-helper/dist` of the folder The
   * Office runs from), which `DeviceHelperFiles` copies; none for a test app, which has no helper.
   */
  readonly deviceHelperSource?: string;
}

@Module({})
export class RunEnvironmentsModule {
  static register({
    imports,
    knownTasks,
    knownPeople,
    containerRuntime,
    hostCores = availableParallelism(),
    serviceOwner = currentOperatingSystem().fileOwner,
    hostedServiceReadiness,
    deviceHelperSource,
  }: RunEnvironmentsModuleOptions): DynamicModule {
    return {
      module: RunEnvironmentsModule,
      imports: [...imports, ScheduleModule, BusyWorkModule, EngineModule],
      controllers: [
        ProjectRunEnvironmentsController,
        ProjectSharedCacheController,
        ProjectBuildCacheController,
        RunEnvironmentOfficeLimitsController,
        RunEnvironmentOfficeActionsController,
      ],
      providers: [
        containerRuntime === undefined
          ? { provide: ContainerRuntime, useClass: ComposeCommandLine }
          : { provide: ContainerRuntime, useValue: containerRuntime },
        { provide: RunEnvironmentSettings, useClass: PostgresRunEnvironmentSettings },
        { provide: SharedCacheRepository, useClass: PostgresSharedCacheRepository },
        SharedCacheCopies,
        { provide: KnownProjects, useClass: ProjectsKnownProjects },
        BuildCaches,
        { provide: SharedCacheSources, useClass: ProjectsSharedCacheSources },
        { provide: FireAlarmSignals, useClass: WorkFireAlarmSignals },
        SharedCacheFills,
        { provide: HostCores, useValue: new HostCores(hostCores) },
        { provide: ServiceOwner, useValue: serviceOwnerOf(serviceOwner) },
        { provide: KnownTasks, useExisting: knownTasks },
        { provide: KnownPeople, useExisting: knownPeople },
        {
          provide: HostedServiceReadiness,
          useValue: new HostedServiceReadiness(hostedServiceReadiness),
        },
        { provide: DeviceHelperSource, useValue: new DeviceHelperSource(deviceHelperSource) },
        DeviceHelperFiles,
        HostedServices,
        ActionRunEnvironments,
        PairingEnvironments,
        ExperimentsGoingOn,
        RunEnvironmentCommandVariables,
        RunEnvironmentFolders,
        RunEnvironmentImages,
        RunEnvironmentRoom,
        RunEnvironmentSlots,
        RunEnvironments,
        RunEnvironmentDefinitions,
        RunEnvironmentOfficeLimits,
        RunEnvironmentOfficeActions,
        RunEnvironmentWebEvents,
        { provide: ProjectSettings, useClass: ProjectsSettings },
        { provide: RepositoryFiles, useClass: ProjectsRepositoryFiles },
        { provide: SetUpTasks, useClass: WorkSetUpTasks },
        ProjectRunEnvironments,
        ProjectsSetUpRegistration,
        ProjectsRunEnvironmentSwitchRegistration,
        ProjectsDevcontainerServicesRegistration,
        ProjectsTaskRunEnvironments,
      ],
      exports: [
        RunEnvironmentRoom,
        RunEnvironments,
        RunEnvironmentDefinitions,
        HostedServices,
        ActionRunEnvironments,
        PairingEnvironments,
        ExperimentsGoingOn,
        RunEnvironmentCommandVariables,
        DeviceHelperFiles,
        ProjectRunEnvironments,
        BuildCaches,
        SharedCacheFills,
      ],
    };
  }
}
