import { randomUUID } from "node:crypto";
import {
  Injectable,
  Logger,
  Optional,
  type BeforeApplicationShutdown,
  type OnModuleInit,
} from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { DEVICE_HELPER_NOT_BUILT, DeviceHelperFiles } from "../../run-environments/index.js";
import { TaskStateChanged } from "../../work/index.js";
import {
  ANDROID_DIDNT_START,
  BOOT_TIMEOUT_MS,
  emulatorTaskProblemsOf,
  FIRE_ALARM_IS_ON,
  runningForAnotherTask,
  SHUT_DOWN_BEFORE_IT_STARTED,
  startingEmulator,
  TASK_NOT_STARTED,
  TEST_INSTANCE_STARTS_NO_EMULATOR,
  THE_TASK_HAS_ONE,
  type EmulatorWorkstation,
} from "../domain/android-emulator.js";
import { ConnectedDeviceChanged } from "../domain/connected-device-events.js";
import {
  ConnectedDeviceNotFound,
  ConnectedDeviceRefused,
} from "../domain/connected-device-refused.js";
import type { ConnectedDevice, DeviceConnector, DeviceUser } from "../domain/connected-device.js";
import { AndroidEmulators, type RunningEmulator } from "../ports/android-emulators.js";
import { ConnectedDeviceRepository } from "../ports/connected-device-repository.js";
import { DeviceTasks, type DeviceTask } from "../ports/device-tasks.js";
import { OfficeFireAlarm } from "../ports/office-fire-alarm.js";
import { ProjectDeviceFeature } from "../ports/project-features.js";
import { ProjectRunEnvironmentSettings } from "../ports/project-run-environment-settings.js";
import { ConnectedDevices } from "./connected-devices.js";
import { hostHelperArchitecture } from "./device-helper-architecture.js";

/** The lock every start takes, so two at once never both find the one place free. */
const START = "start";

/**
 * The Android emulators of Tasks (spec §2.13.1): starts one clean, one per Task and one in The
 * Office, hands it to `ConnectedDevices` as it boots, and ends its processes as its record ends,
 * whatever ended it. What ends every Connected device ends an emulator there; Park and a restart
 * of The Office end emulators alone, here.
 */
@Injectable()
export class TaskEmulators implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger(TaskEmulators.name);
  private readonly locks = new KeyedLocks();
  /** Each emulator started and not yet wiped, by its record's id. */
  private readonly processes = new Map<string, Promise<RunningEmulator>>();

  constructor(
    private readonly emulators: AndroidEmulators,
    private readonly devices: ConnectedDevices,
    private readonly repository: ConnectedDeviceRepository,
    private readonly tasks: DeviceTasks,
    private readonly runEnvironmentSettings: ProjectRunEnvironmentSettings,
    private readonly deviceFeature: ProjectDeviceFeature,
    private readonly helperFiles: DeviceHelperFiles,
    private readonly fireAlarm: OfficeFireAlarm,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  onModuleInit(): void {
    // The bus waits for it, so whoever ended the record finds nothing of the emulator left.
    this.events.subscribe(ConnectedDeviceChanged, ({ deviceId, state }) =>
      state === "disconnected" ? this.wipe(deviceId) : undefined,
    );
    this.events.subscribe(TaskStateChanged, async ({ taskId, to }) => {
      if (to !== "parked") return;
      for (const emulator of (await this.repository.openOfTask(taskId)).filter(isEmulator)) {
        await this.devices.disconnect(emulator.id, "task-parked");
      }
    });
  }

  /** What the next one starts with, or what the workstation lacks. */
  workstation(): Promise<EmulatorWorkstation> {
    return this.emulators.workstation();
  }

  /**
   * Starts a clean one for the Task, answering its record at once, Starting. Refused with every
   * reason of the Task's and its Project's, then by the first thing that holds: a test instance,
   * the fire alarm, what the workstation lacks, the Task's own, another Task's.
   */
  async start(taskId: string, by: DeviceConnector): Promise<ConnectedDevice> {
    const task = await this.tasks.find(taskId);
    if (task === undefined) throw ConnectedDeviceNotFound.task(taskId);
    const problems = await this.problemsOf(task);
    if (problems.length > 0) throw new ConnectedDeviceRefused(problems);
    if (this.testInstance.on) throw new ConnectedDeviceRefused([TEST_INSTANCE_STARTS_NO_EMULATOR]);
    if (await this.fireAlarm.isOn()) throw new ConnectedDeviceRefused([FIRE_ALARM_IS_ON]);
    if ((await this.helperFiles.executableFor(hostHelperArchitecture())) === undefined) {
      throw new ConnectedDeviceRefused([DEVICE_HELPER_NOT_BUILT]);
    }
    const workstation = await this.emulators.workstation();
    if ("missing" in workstation) throw new ConnectedDeviceRefused([workstation.missing]);
    const { version } = workstation;

    const { device, event } = startingEmulator({
      id: randomUUID(),
      taskId,
      projectId: task.projectId,
      androidVersion: version.name,
      startedBy: by,
      startedAt: this.schedule.now(),
    });
    const starting = await this.locks.run(START, async () => {
      await this.refuseWhileOneRuns(taskId);
      // One whose record ended may still be on its way out: it holds its place until it is gone.
      await Promise.all([...this.processes.keys()].map((id) => this.wipe(id)));
      const { heldBy } = await this.repository.insert(device);
      if (heldBy !== undefined) throw new ConnectedDeviceRefused([THE_TASK_HAS_ONE]);
      await this.events.publish(event);
      await this.refuseIfEndedMeanwhile(device.id, taskId);
      const process = this.emulators.start(device.id, version);
      this.processes.set(device.id, process);
      return process.catch((error: unknown) => wordsOf(error));
    });
    void this.follow(device.id, starting).catch((error: unknown) => {
      this.logger.error(`The emulator ${device.id} wasn't followed.`, error);
    });
    return device;
  }

  /** Shuts it down and wipes it, by a user; one shut down already stays as it ended. */
  async shutDown(id: string, by: DeviceUser): Promise<ConnectedDevice> {
    if (!isEmulator(await this.devices.read(id))) throw ConnectedDeviceNotFound.device(id);
    return this.devices.disconnect(id, "by-user", by);
  }

  /**
   * As The Office starts, before it takes a request: ends what an earlier run of it left on the
   * workstation, then its open records.
   */
  async sweep(): Promise<void> {
    await this.emulators.sweep();
    for (const emulator of (await this.repository.allOpen()).filter(isEmulator)) {
      await this.devices.disconnect(emulator.id, "office-restarted");
    }
  }

  async beforeApplicationShutdown(): Promise<void> {
    for (const id of this.processes.keys()) {
      await this.devices
        .disconnect(id, "office-restarted")
        .then(() => this.wipe(id))
        .catch((error: unknown) => {
          this.logger.warn(`The emulator ${id} wasn't shut down as the service stopped.`, error);
        });
    }
  }

  /** Every reason of the Task's and its Project's that it starts none, in the UI's words. */
  private async problemsOf(task: DeviceTask): Promise<string[]> {
    const runEnvironmentOn = await this.runEnvironmentSettings.isOn(task.projectId);
    const problems = emulatorTaskProblemsOf({ taskState: task.state, runEnvironmentOn });
    // Connected devices reads off without a Run environment, whose own reason is given already.
    const switchedOff = runEnvironmentOn
      ? await this.deviceFeature.switchedOffReasonOf(task.projectId)
      : undefined;
    return switchedOff === undefined ? problems : [...problems, switchedOff];
  }

  /**
   * Weighs the Task again once the record is kept, before anything runs: what ends a Task's devices
   * finds only kept records, so an end just before that would leave an emulator nobody ends.
   */
  private async refuseIfEndedMeanwhile(id: string, taskId: string): Promise<void> {
    const task = await this.tasks.find(taskId);
    const problems = task === undefined ? [TASK_NOT_STARTED] : await this.problemsOf(task);
    if (problems.length > 0) {
      await this.devices.disconnect(id, "error", undefined, problems.join(" "));
      throw new ConnectedDeviceRefused(problems);
    }
    if ((await this.devices.read(id)).state === "disconnected") {
      throw new ConnectedDeviceRefused([SHUT_DOWN_BEFORE_IT_STARTED]);
    }
  }

  private async refuseWhileOneRuns(taskId: string): Promise<void> {
    const open = (await this.repository.allOpen()).filter(isEmulator);
    if (open.some((emulator) => emulator.taskId === taskId)) {
      throw new ConnectedDeviceRefused([THE_TASK_HAS_ONE]);
    }
    const otherId = open[0]?.taskId;
    if (otherId == null) return;
    const other = await this.tasks.find(otherId);
    const otherTask = { id: otherId, title: other?.title ?? otherId };
    throw new ConnectedDeviceRefused([runningForAnotherTask(otherTask)], otherTask);
  }

  /** From its start to its end: hands it over once Android is up, and says why it ended. */
  private async follow(id: string, started: RunningEmulator | string): Promise<void> {
    if (typeof started === "string") {
      await this.devices.disconnect(id, "error", undefined, started);
      return;
    }
    const wait = this.schedule.once(
      "android-emulator-boot",
      new Date(this.schedule.now().getTime() + BOOT_TIMEOUT_MS),
      async () => {
        await this.devices.disconnect(id, "error", undefined, ANDROID_DIDNT_START);
      },
    );
    const endedFirst = await Promise.race([
      started.booted.then(() => false),
      started.ended.then(() => true),
    ]);
    wait.cancel();
    if (!endedFirst) await this.devices.emulatorBooted(id, started.openRelay());
    // A record that ended first, which is why it ended, keeps its own reason.
    await this.devices.disconnect(id, "error", undefined, await started.ended);
  }

  /** Ends the emulator's processes and deletes its files; nothing for any other device. */
  private async wipe(id: string): Promise<void> {
    const process = this.processes.get(id);
    if (process === undefined) return;
    const running = await process.catch(() => undefined);
    await running?.stop();
    this.processes.delete(id);
  }
}

function isEmulator(device: ConnectedDevice): boolean {
  return device.kind === "android-emulator";
}

function wordsOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
