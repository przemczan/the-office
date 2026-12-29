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
import { AlarmSounded, AllClearGiven, TaskStateChanged } from "../../work/index.js";
import {
  androidBooted,
  ANDROID_DIDNT_START,
  BOOT_TIMEOUT_MS,
  emulatorInLine,
  emulatorTaskProblemsOf,
  emulatorUsed,
  FIRE_ALARM_IS_ON,
  isEmulator,
  NEWEST_INSTALLED,
  SHUT_DOWN_BEFORE_IT_STARTED,
  shutsDownAt,
  TASK_NOT_STARTED,
  TEST_INSTANCE_STARTS_NO_EMULATOR,
  THE_TASK_HAS_NONE,
  THE_TASK_HAS_ONE,
  turnGiven,
  versionToStart,
  type EmulatorWorkstation,
  type VersionToStart,
} from "../domain/android-emulator.js";
import { AndroidEmulatorSettingsChanged } from "../domain/android-emulator-settings.js";
import { gbOf } from "../domain/emulator-turns.js";
import { ConnectedDeviceChanged } from "../domain/connected-device-events.js";
import {
  ConnectedDeviceNotFound,
  ConnectedDeviceRefused,
} from "../domain/connected-device-refused.js";
import type { ConnectedDevice, DeviceConnector } from "../domain/connected-device.js";
import { AndroidEmulators, type RunningEmulator } from "../ports/android-emulators.js";
import { ConnectedDeviceRepository } from "../ports/connected-device-repository.js";
import { DeviceTasks, type DeviceTask } from "../ports/device-tasks.js";
import { OfficeFireAlarm } from "../ports/office-fire-alarm.js";
import { ProjectAndroidVersions } from "../ports/project-android-versions.js";
import { ProjectDeviceFeature } from "../ports/project-features.js";
import { ProjectRunEnvironmentSettings } from "../ports/project-run-environment-settings.js";
import { AndroidEmulatorLimits } from "./android-emulator-limits.js";
import { ConnectedDevices } from "./connected-devices.js";
import { hostHelperArchitecture } from "./device-helper-architecture.js";
import { EmulatorLine } from "./emulator-line.js";

/** The lock turns are given under, so two at once never both take the last place. */
const TURNS = "turns";
/** The job that notices use, ends what wasn't used, and gives turns as memory or disk frees up. */
export const EMULATORS_TICK = "android-emulators";
const TICK_MS = 30_000;

/** What the next emulator starts with, or the first thing missing, with all that was looked at. */
export interface WorkstationFor {
  readonly workstation: EmulatorWorkstation;
  readonly next: VersionToStart;
  /** The workstation's whole memory. */
  readonly memoryGb: number;
}

/**
 * The Android emulators of Tasks (spec §2.13.1): puts one in line, starts it clean at its turn,
 * hands it to `ConnectedDevices` as it boots, ends it once unused for its Idle time, and ends its
 * processes as its record ends, whatever ended it. What ends every Connected device ends an
 * emulator there; Park and a restart of The Office end emulators alone, here.
 */
@Injectable()
export class TaskEmulators implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger(TaskEmulators.name);
  private readonly locks = new KeyedLocks();
  /** Each emulator started and not yet wiped, by its record's id. */
  private readonly processes = new Map<string, Promise<RunningEmulator>>();
  /** Not before the sweep, so none an earlier run left in line starts, nor as the service stops. */
  private givesTurns = false;
  /** Each waiting one's turn as last told, so a tick that changes nothing tells nothing. */
  private toldTurns: ReadonlyMap<string, string> = new Map();

  constructor(
    private readonly emulators: AndroidEmulators,
    private readonly devices: ConnectedDevices,
    private readonly repository: ConnectedDeviceRepository,
    private readonly tasks: DeviceTasks,
    private readonly runEnvironmentSettings: ProjectRunEnvironmentSettings,
    private readonly deviceFeature: ProjectDeviceFeature,
    private readonly helperFiles: DeviceHelperFiles,
    private readonly fireAlarm: OfficeFireAlarm,
    private readonly line: EmulatorLine,
    private readonly limits: AndroidEmulatorLimits,
    private readonly androidVersions: ProjectAndroidVersions,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  onModuleInit(): void {
    // The bus waits for it, so whoever ended the record finds nothing of the emulator left.
    this.events.subscribe(ConnectedDeviceChanged, async ({ deviceId, state }) => {
      if (state !== "disconnected") return;
      await this.wipe(deviceId);
      this.giveTurnsSoon();
    });
    this.events.subscribe(TaskStateChanged, async ({ taskId, to }) => {
      if (to !== "parked") return;
      for (const emulator of (await this.repository.openOfTask(taskId)).filter(isEmulator)) {
        await this.devices.disconnect(emulator.id, "task-parked");
      }
    });
    this.events.subscribe(AndroidEmulatorSettingsChanged, () => this.giveTurnsSoon());
    this.events.subscribe(AlarmSounded, () => this.giveTurnsSoon());
    this.events.subscribe(AllClearGiven, () => this.giveTurnsSoon());
  }

  /** What the workstation has, and what the Project's next one starts with, or the newest version's. */
  async workstation(projectId?: string): Promise<WorkstationFor> {
    const [workstation, choice, { memoryBytes }] = await Promise.all([
      this.emulators.workstation(),
      projectId === undefined ? NEWEST_INSTALLED : this.androidVersions.choiceOf(projectId),
      this.emulators.room(),
    ]);
    return { workstation, next: versionToStart(workstation, choice), memoryGb: gbOf(memoryBytes) };
  }

  /**
   * Puts a clean one for the Task in line, and answers its record: Starting when its turn came at
   * once, else Waiting for a turn. Refused with every reason of the Task's and its Project's, then
   * by the first thing that holds: a test instance, the fire alarm, what the workstation lacks, the
   * Task's own.
   */
  async start(taskId: string, by: DeviceConnector): Promise<ConnectedDevice> {
    const task = await this.tasks.find(taskId);
    if (task === undefined) throw ConnectedDeviceNotFound.task(taskId);
    const problems = await this.problemsOf(task);
    if (problems.length > 0) throw new ConnectedDeviceRefused(problems);
    if (this.testInstance.on) throw new ConnectedDeviceRefused([TEST_INSTANCE_STARTS_NO_EMULATOR]);
    if (await this.fireAlarm.isOn()) throw new ConnectedDeviceRefused([FIRE_ALARM_IS_ON]);
    if (!(await this.helperIsBuilt())) {
      throw new ConnectedDeviceRefused([DEVICE_HELPER_NOT_BUILT]);
    }
    const { next } = await this.workstation(task.projectId);
    if ("missing" in next) throw new ConnectedDeviceRefused([next.missing]);

    const { device, event } = emulatorInLine({
      id: randomUUID(),
      taskId,
      projectId: task.projectId,
      androidVersion: next.version.name,
      startedBy: by,
      startedAt: this.schedule.now(),
    });
    const { heldBy } = await this.repository.insert(device);
    if (heldBy !== undefined) throw new ConnectedDeviceRefused([THE_TASK_HAS_ONE]);
    await this.events.publish(event);
    await this.refuseIfEndedMeanwhile(device.id, taskId);
    await this.giveTurns();
    return this.devices.read(device.id);
  }

  /** The emulator itself while Android is up in it and its record is open; undefined otherwise. */
  async running(id: string): Promise<RunningEmulator | undefined> {
    const process = this.processes.get(id);
    const state = process && (await this.devices.read(id)).state;
    return state === "connected" || state === "waiting-for-run-environment"
      ? process?.catch(() => undefined)
      : undefined;
  }

  /** Whether one could start for the Task, at once or at its turn: what a Stage's message says. */
  async couldStartFor(taskId: string): Promise<boolean> {
    if (this.testInstance.on) return false;
    const task = await this.tasks.find(taskId);
    if (task === undefined || (await this.problemsOf(task)).length > 0) return false;
    if (!(await this.helperIsBuilt())) return false;
    return "version" in (await this.workstation(task.projectId)).next;
  }

  /** Counts a use adb's bytes don't show, such as a screenshot, as now. */
  async used(id: string): Promise<void> {
    await this.keepUsedAt(id, this.schedule.now());
  }

  /** Tells whoever shows it to read it again, its record unchanged. */
  async tell(id: string): Promise<void> {
    const { taskId, state } = await this.devices.read(id);
    await this.events.publish(new ConnectedDeviceChanged(taskId, id, null, state));
  }

  /**
   * Shuts the Task's down and wipes it, or takes it out of the line, by a user or a person; with
   * none open, answers the newest, as it ended.
   */
  async shutDown(taskId: string, by: DeviceConnector): Promise<ConnectedDevice> {
    if ((await this.tasks.find(taskId)) === undefined) throw ConnectedDeviceNotFound.task(taskId);
    const open = await this.openOf(taskId);
    if (open !== undefined) return this.devices.disconnect(open.id, "by-user", by);
    const newest = (await this.repository.listOfTask(taskId)).find(isEmulator);
    if (newest === undefined) throw new ConnectedDeviceRefused([THE_TASK_HAS_NONE]);
    return newest;
  }

  /** The Task's emulator that isn't Disconnected, one waiting for a turn included. */
  async openOf(taskId: string): Promise<ConnectedDevice | undefined> {
    return (await this.repository.openOfTask(taskId)).find(isEmulator);
  }

  /**
   * As The Office starts, before it takes a request: ends what an earlier run of it left on the
   * workstation, then its open records. Turns are given from then on, after a sweep that failed
   * too, or every start would wait in line until the next restart.
   */
  async sweep(): Promise<void> {
    try {
      await this.emulators.sweep();
      for (const emulator of (await this.repository.allOpen()).filter(isEmulator)) {
        await this.devices.disconnect(emulator.id, "office-restarted");
      }
    } finally {
      this.givesTurns = true;
      this.schedule.every(EMULATORS_TICK, TICK_MS, () => this.tick());
    }
  }

  async beforeApplicationShutdown(): Promise<void> {
    if (!this.givesTurns) return;
    this.givesTurns = false;
    try {
      // A turn being given is given first, so its emulator is among those ended.
      await this.locks.run(TURNS, () => Promise.resolve());
      const { running, waiting } = await this.line.read();
      for (const { id } of [...waiting, ...running]) {
        await this.devices.disconnect(id, "office-restarted");
      }
    } catch (error) {
      this.logger.warn("The emulators' records weren't ended as the service stopped.", error);
    }
    await Promise.all([...this.processes.keys()].map((id) => this.wipe(id)));
  }

  /** Every 30 seconds: keeps when each was last used, ends those unused too long, gives turns. */
  private async tick(): Promise<void> {
    const { idleMinutes } = await this.limits.read();
    for (const emulator of (await this.line.read()).running) {
      const used = await this.keepUse(emulator);
      const until = shutsDownAt(used, idleMinutes);
      if (until !== undefined && until <= this.schedule.now()) {
        await this.devices.disconnect(emulator.id, "not-used");
      }
    }
    await this.giveTurns();
  }

  /** Its record, with its last use kept and told when it moved. */
  private async keepUse(emulator: ConnectedDevice): Promise<ConnectedDevice> {
    // One still being started is on its way to its first use.
    if (emulator.state === "starting") return emulator;
    const process = await this.processes.get(emulator.id)?.catch(() => undefined);
    const usedAt = process?.usedAt;
    return (usedAt && (await this.keepUsedAt(emulator.id, usedAt))) ?? emulator;
  }

  /** Its record with that use kept and told; undefined when it kept a later one, or ended. */
  private async keepUsedAt(id: string, usedAt: Date): Promise<ConnectedDevice | undefined> {
    const changed = await this.repository.update(id, (kept) => emulatorUsed(kept, usedAt));
    if (changed === undefined) return undefined;
    await this.events.publish(changed.event);
    return changed.device;
  }

  /** Gives turns once whoever called is done, holding nothing up. */
  private giveTurnsSoon(): void {
    void this.giveTurns().catch((error: unknown) => {
      this.logger.error("The next Android emulator in line wasn't started.", error);
    });
  }

  /** Starts each one whose turn it is, then tells those still waiting whose place or wait changed. */
  private giveTurns(): Promise<void> {
    return this.locks.runDetached(TURNS, async () => {
      while (this.givesTurns) {
        const { waiting, waitsFor } = await this.line.read(this.processes.keys());
        const [next] = waiting;
        if (next === undefined || waitsFor !== undefined) break;
        await this.giveTurn(next);
      }
      if (this.givesTurns) await this.tellTurns();
    });
  }

  /** Takes it out of the line, whatever comes of it: started, ended as an error, or gone already. */
  private async giveTurn({ id, projectId }: ConnectedDevice): Promise<void> {
    const { next } = await this.workstation(projectId);
    if ("missing" in next) {
      await this.devices.disconnect(id, "error", undefined, next.missing);
      return;
    }
    const { version } = next;
    const given = await this.repository.update(id, (device) =>
      turnGiven(device, version.name, this.schedule.now()),
    );
    if (given === undefined) return;
    await this.events.publish(given.event);
    if ((await this.devices.read(id)).state === "disconnected") return;
    const process = this.emulators.start(id, version);
    this.processes.set(id, process);
    void this.follow(id, process).catch((error: unknown) => {
      this.logger.error(`The emulator ${id} wasn't followed.`, error);
    });
    // Ended between the read and the start, when there was nothing to wipe yet.
    if ((await this.devices.read(id)).state === "disconnected") await this.wipe(id);
  }

  private async tellTurns(): Promise<void> {
    const { waiting } = await this.line.read();
    const turns = await this.line.nowOf(waiting);
    const told = new Map([...turns].map(([id, { turn }]) => [id, JSON.stringify(turn)]));
    const before = this.toldTurns;
    this.toldTurns = told;
    for (const { id, taskId, state } of waiting) {
      if (told.get(id) === before.get(id)) continue;
      await this.events.publish(new ConnectedDeviceChanged(taskId, id, null, state));
    }
  }

  /** Whether there is a device helper to reach the emulator by, which a build without Go lacks. */
  private async helperIsBuilt(): Promise<boolean> {
    return (await this.helperFiles.executableFor(hostHelperArchitecture())) !== undefined;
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

  /** From its start to its end: hands it over once Android is up, and says why it ended. */
  private async follow(id: string, process: Promise<RunningEmulator>): Promise<void> {
    const started = await process.catch((error: unknown) => wordsOf(error));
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
    if (!endedFirst) {
      await this.repository.update(id, (device) => androidBooted(device, this.schedule.now()));
      await this.devices.emulatorBooted(id, started.openRelay());
    }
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

function wordsOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
