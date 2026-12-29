import { Module, type DynamicModule, type ModuleMetadata, type Type } from "@nestjs/common";
import { EngineModule } from "../engine/index.js";
import { OfficeDataDirectory } from "../../platform/office-data/office-data-directory.js";
import { Schedule } from "../../platform/schedule/schedule.js";
import { ScheduleModule } from "../../platform/schedule/schedule.module.js";
import {
  WorkstationAndroidEmulators,
  type WorkstationAndroidEmulatorsOptions,
} from "./adapters/android-emulator/workstation-android-emulators.js";
import { AndroidEmulatorsController } from "./adapters/http/android-emulators.controller.js";
import { AndroidEmulatorSettingsController } from "./adapters/http/android-emulator-settings.controller.js";
import { AndroidEmulatorSettingsOfficeActionsController } from "./adapters/http/android-emulator-settings-office-actions.controller.js";
import { AndroidEmulatorOfficeActionsController } from "./adapters/http/android-emulator-office-actions.controller.js";
import { DeviceOfficeActionsController } from "./adapters/http/device-office-actions.controller.js";
import { DevicesController } from "./adapters/http/devices.controller.js";
import { ProjectDevicesController } from "./adapters/http/project-devices.controller.js";
import { AdbKeyFrames } from "./adapters/device-helper/adb-key-frames.js";
import { AndroidEmulatorSettingsOfficeActions } from "./adapters/office-actions/android-emulator-settings-office-actions.js";
import { AndroidEmulatorScreenTools } from "./adapters/office-tools/android-emulator-screen-tools.js";
import { AndroidEmulatorOfficeActions } from "./adapters/office-actions/android-emulator-office-actions.js";
import { DeviceOfficeActions } from "./adapters/office-actions/device-office-actions.js";
import { PostgresAndroidEmulatorSettings } from "./adapters/postgres/postgres-android-emulator-settings.js";
import { PostgresAdbKeyRepository } from "./adapters/postgres/postgres-adb-key-repository.js";
import { PostgresConnectedDeviceRepository } from "./adapters/postgres/postgres-connected-device-repository.js";
import { PostgresProjectDeviceRepository } from "./adapters/postgres/postgres-project-device-repository.js";
import { ProjectsAndroidVersions } from "./adapters/projects/projects-android-versions.js";
import { ProjectsDeviceFeature } from "./adapters/projects/projects-device-feature.js";
import { ProjectsPairingDefinitions } from "./adapters/projects/projects-pairing-definitions.js";
import { ProjectsRunEnvironmentStart } from "./adapters/projects/projects-run-environment-start.js";
import { WorktreeScreenCaptureFiles } from "./adapters/projects/worktree-screen-capture-files.js";
import { RunEnvironmentsPairingStart } from "./adapters/run-environments/run-environments-pairing-start.js";
import { RunEnvironmentsSettings } from "./adapters/run-environments/run-environments-settings.js";
import { AndroidEmulatorSettingsWebEvents } from "./adapters/websocket/android-emulator-settings-web-events.js";
import { ConnectedDeviceWebEvents } from "./adapters/websocket/connected-device-web-events.js";
import { DeviceRelayRoute } from "./adapters/websocket/device-relay-route.js";
import { EmulatorScreenRoute } from "./adapters/websocket/emulator-screen-route.js";
import { ProjectDeviceWebEvents } from "./adapters/websocket/project-device-web-events.js";
import { WorkDeviceTasks } from "./adapters/work/work-device-tasks.js";
import { WorkFireAlarm } from "./adapters/work/work-fire-alarm.js";
import { AdbInRunEnvironment } from "./application/adb-in-run-environment.js";
import { AndroidEmulatorLimits } from "./application/android-emulator-limits.js";
import { AwaitedEmulators } from "./application/awaited-emulators.js";
import { AndroidUsbDevices } from "./application/android-usb-devices.js";
import { ConnectedDevices } from "./application/connected-devices.js";
import { OpenDevices } from "./application/open-devices.js";
import { ProjectDevices } from "./application/project-devices.js";
import { EmulatorCaptures } from "./application/emulator-captures.js";
import { EmulatorLine } from "./application/emulator-line.js";
import { EmulatorScreens } from "./application/emulator-screens.js";
import { RecordingsGoingOn } from "./application/recordings-going-on.js";
import { TaskEmulators } from "./application/task-emulators.js";
import { WirelessDevices } from "./application/wireless-devices.js";
import { AdbKeyInput } from "./ports/adb-key-input.js";
import { AdbKeyRepository } from "./ports/adb-key-repository.js";
import { AndroidEmulatorSettingsStore } from "./ports/android-emulator-settings-store.js";
import { AndroidEmulators } from "./ports/android-emulators.js";
import { ConnectedDeviceRepository } from "./ports/connected-device-repository.js";
import { DeviceTasks } from "./ports/device-tasks.js";
import { OfficeFireAlarm } from "./ports/office-fire-alarm.js";
import { PairingDefinitions } from "./ports/pairing-definitions.js";
import { PairingEnvironmentStart } from "./ports/pairing-environment-start.js";
import { ProjectDeviceRepository } from "./ports/project-device-repository.js";
import { ProjectAndroidVersions } from "./ports/project-android-versions.js";
import { ProjectDeviceFeature } from "./ports/project-features.js";
import { ProjectRunEnvironmentSettings } from "./ports/project-run-environment-settings.js";
import { ScreenCaptureFiles } from "./ports/screen-capture-files.js";
import { SessionPeople } from "./ports/session-people.js";
import { RunEnvironmentStart } from "./ports/run-environment-start.js";

export interface DevicesModuleOptions {
  /**
   * Work, Projects, Run environments and Conversations: Work's `TaskService`,
   * `TaskConnectedDevices` and `FireAlarmService`, Projects' `TaskWorktrees`, `ProjectFeatures`,
   * `PairingDefinitionExports`, `ProjectService`, `InstalledAndroidVersions` and
   * `ProjectDeviceLines`, Run environments' `RunEnvironments`, `DeviceHelperFiles`,
   * `RunEnvironmentCommandVariables`, `ProjectRunEnvironments` and `PairingEnvironments`, and
   * Conversations' `SessionThreads`, which knows the person behind the Office actions.
   */
  readonly imports: NonNullable<ModuleMetadata["imports"]>;
  /** Conversations' `SessionThreads`, which knows the person at work in an engine session. */
  readonly sessionPeople: Type<SessionPeople>;
  /** Where the workstation's Android SDK is looked for, and what an emulator's guard keeps it from. */
  readonly androidEmulators: Omit<WorkstationAndroidEmulatorsOptions, "folder">;
}

@Module({})
export class DevicesModule {
  static register({
    imports,
    sessionPeople,
    androidEmulators,
  }: DevicesModuleOptions): DynamicModule {
    return {
      module: DevicesModule,
      imports: [...imports, EngineModule, ScheduleModule],
      controllers: [
        DevicesController,
        AndroidEmulatorsController,
        AndroidEmulatorOfficeActionsController,
        AndroidEmulatorSettingsController,
        AndroidEmulatorSettingsOfficeActionsController,
        ProjectDevicesController,
        DeviceOfficeActionsController,
      ],
      providers: [
        { provide: ConnectedDeviceRepository, useClass: PostgresConnectedDeviceRepository },
        { provide: AndroidEmulatorSettingsStore, useClass: PostgresAndroidEmulatorSettings },
        { provide: AdbKeyRepository, useClass: PostgresAdbKeyRepository },
        { provide: AdbKeyInput, useClass: AdbKeyFrames },
        { provide: DeviceTasks, useClass: WorkDeviceTasks },
        { provide: ProjectRunEnvironmentSettings, useClass: RunEnvironmentsSettings },
        { provide: RunEnvironmentStart, useClass: ProjectsRunEnvironmentStart },
        { provide: ProjectDeviceFeature, useClass: ProjectsDeviceFeature },
        { provide: ProjectAndroidVersions, useClass: ProjectsAndroidVersions },
        { provide: ProjectDeviceRepository, useClass: PostgresProjectDeviceRepository },
        { provide: PairingDefinitions, useClass: ProjectsPairingDefinitions },
        { provide: PairingEnvironmentStart, useClass: RunEnvironmentsPairingStart },
        { provide: ScreenCaptureFiles, useClass: WorktreeScreenCaptureFiles },
        { provide: SessionPeople, useExisting: sessionPeople },
        { provide: OfficeFireAlarm, useClass: WorkFireAlarm },
        {
          provide: AndroidEmulators,
          useFactory: (officeData: OfficeDataDirectory, schedule: Schedule) =>
            new WorkstationAndroidEmulators(
              { ...androidEmulators, folder: officeData.folder("emulators") },
              schedule,
            ),
          inject: [OfficeDataDirectory, Schedule],
        },
        AdbInRunEnvironment,
        AndroidUsbDevices,
        WirelessDevices,
        ConnectedDevices,
        AndroidEmulatorLimits,
        EmulatorLine,
        RecordingsGoingOn,
        EmulatorScreens,
        OpenDevices,
        TaskEmulators,
        AwaitedEmulators,
        EmulatorCaptures,
        ProjectDevices,
        DeviceOfficeActions,
        AndroidEmulatorOfficeActions,
        AndroidEmulatorScreenTools,
        AndroidEmulatorSettingsOfficeActions,
        AndroidEmulatorSettingsWebEvents,
        ConnectedDeviceWebEvents,
        ProjectDeviceWebEvents,
        DeviceRelayRoute,
        EmulatorScreenRoute,
      ],
      exports: [ConnectedDevices, OpenDevices, ProjectDevices, TaskEmulators],
    };
  }
}
