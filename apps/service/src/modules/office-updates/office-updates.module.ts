import { join } from "node:path";
import { Module, type DynamicModule } from "@nestjs/common";
import { ExternalCallsModule } from "../../platform/external-calls/external-calls.module.js";
import { ExternalCalls } from "../../platform/external-calls/external-calls.js";
import { processorArchitecture } from "../../platform/os/current-operating-system.js";
import { ScheduleModule } from "../../platform/schedule/schedule.module.js";
import { EngineModule } from "../engine/index.js";
import { ContainerRestart } from "./adapters/docker/container-restart.js";
import { DockerCliOfficeContainer } from "./adapters/docker/docker-cli-office-container.js";
import { UpdaterHandOff } from "./adapters/docker/updater-hand-off.js";
import { FilesystemOfficeReleaseStamp } from "./adapters/filesystem/filesystem-office-release-stamp.js";
import { FilesystemUpdateFolder } from "./adapters/filesystem/filesystem-update-folder.js";
import { LauncherHandOff } from "./adapters/filesystem/launcher-hand-off.js";
import { LauncherRestart } from "./adapters/filesystem/launcher-restart.js";
import { CommandLineOfficeCheckout } from "./adapters/git/command-line-office-checkout.js";
import { GitHubOfficeReleases } from "./adapters/github/github-office-releases.js";
import { OfficeUpdateOfficeActionsController } from "./adapters/http/office-update-office-actions.controller.js";
import { OfficeUpdatesController } from "./adapters/http/office-updates.controller.js";
import { ScheduledExitRefusalsFilter } from "./adapters/http/scheduled-exit-refusals.filter.js";
import { OfficeUpdateOfficeActions } from "./adapters/office-actions/office-update-office-actions.js";
import { OfficeUpdateWebEvents } from "./adapters/websocket/office-update-web-events.js";
import { InstalledOffice } from "./application/installed-office.js";
import { OfficeInstallSetting } from "./application/office-install.js";
import { OfficeRestarts } from "./application/office-restarts.js";
import { OfficeUpdates } from "./application/office-updates.js";
import { ScheduledExits } from "./application/scheduled-exits.js";
import { BusyWorkModule } from "../busy-work/index.js";
import type { InstallKind } from "./domain/install-kind.js";
import { OfficeCheckout } from "./ports/office-checkout.js";
import { OfficeContainer } from "./ports/office-container.js";
import { OfficeReleaseStamp } from "./ports/office-release-stamp.js";
import { OfficeReleases } from "./ports/office-releases.js";
import { RestartHandOff } from "./ports/restart-hand-off.js";
import { UpdateFolder } from "./ports/update-folder.js";
import { UpdateHandOff } from "./ports/update-hand-off.js";
import { UpdateSystem } from "./ports/update-system.js";

export interface OfficeUpdatesOptions {
  /**
   * The folder The Office's service runs from: its own git checkout, or an Office release, which
   * carries its stamp there.
   */
  readonly checkout: string;
  /** The folder the launcher shares with the service; absent without the launcher. */
  readonly updateFolder: string | undefined;
  /** `OFFICE_INSTALL`: how The Office was installed; unset in a checkout. */
  readonly install?: InstallKind | undefined;
  /** Where a container keeps its update folder, for the Office updater. */
  readonly officeDataDirectory?: string;
  /** GitHub's API, where a release or a container reads GitHub Releases. */
  readonly gitHubApiUrl?: string;
}

const GITHUB_API_URL = "https://api.github.com";

@Module({})
export class OfficeUpdatesModule {
  static register({
    checkout,
    updateFolder,
    install,
    officeDataDirectory,
    gitHubApiUrl = GITHUB_API_URL,
  }: OfficeUpdatesOptions): DynamicModule {
    // A container has no launcher: its update folder is the Office updater's, in the data directory.
    const containerData = install === "container" ? officeDataDirectory : undefined;
    const folder = new FilesystemUpdateFolder(
      updateFolder ?? (containerData === undefined ? undefined : join(containerData, "update")),
    );
    const container = new DockerCliOfficeContainer();
    return {
      module: OfficeUpdatesModule,
      imports: [ScheduleModule, BusyWorkModule, EngineModule, ExternalCallsModule],
      controllers: [OfficeUpdatesController, OfficeUpdateOfficeActionsController],
      providers: [
        {
          provide: OfficeCheckout,
          useFactory: (externalCalls: ExternalCalls) =>
            new CommandLineOfficeCheckout(checkout, externalCalls),
          inject: [ExternalCalls],
        },
        { provide: OfficeReleaseStamp, useValue: new FilesystemOfficeReleaseStamp(checkout) },
        {
          provide: OfficeReleases,
          useFactory: (externalCalls: ExternalCalls) =>
            new GitHubOfficeReleases(gitHubApiUrl, externalCalls),
          inject: [ExternalCalls],
        },
        { provide: OfficeContainer, useValue: container },
        { provide: UpdateFolder, useValue: folder },
        {
          provide: UpdateHandOff,
          useFactory: (updates: UpdateFolder, office: OfficeContainer) =>
            containerData === undefined
              ? new LauncherHandOff(updates)
              : new UpdaterHandOff(updates, office, containerData),
          inject: [UpdateFolder, OfficeContainer],
        },
        {
          provide: RestartHandOff,
          useFactory: (updates: UpdateFolder, office: OfficeContainer) =>
            install === "container" ? new ContainerRestart(office) : new LauncherRestart(updates),
          inject: [UpdateFolder, OfficeContainer],
        },
        {
          provide: UpdateSystem,
          useValue: {
            architecture: processorArchitecture(),
          },
        },
        { provide: OfficeInstallSetting, useValue: new OfficeInstallSetting(install) },
        InstalledOffice,
        ScheduledExits,
        OfficeUpdates,
        OfficeRestarts,
        OfficeUpdateOfficeActions,
        ScheduledExitRefusalsFilter,
        OfficeUpdateWebEvents,
      ],
      exports: [OfficeUpdates, ScheduledExits],
    };
  }
}
