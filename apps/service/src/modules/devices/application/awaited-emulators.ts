import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { START_WAIT_MS, THE_TASK_HAS_ONE } from "../domain/android-emulator.js";
import { ConnectedDeviceChanged } from "../domain/connected-device-events.js";
import { ConnectedDeviceRefused } from "../domain/connected-device-refused.js";
import type {
  ConnectedDevice,
  ConnectedDeviceState,
  DeviceConnector,
} from "../domain/connected-device.js";
import { ConnectedDevices } from "./connected-devices.js";
import { TaskEmulators } from "./task-emulators.js";

/**
 * The states time alone moves on. Waiting for the run environment isn't one: a command of the
 * Agent's own starts that, which it can't run while its call waits here.
 */
const ON_ITS_WAY: ReadonlySet<ConnectedDeviceState> = new Set([
  "waiting-for-turn",
  "starting",
  "connecting",
]);

/** An Agent's start of its Task's emulator, which answers once it is there (spec §2.13.1). */
@Injectable()
export class AwaitedEmulators implements OnModuleInit {
  /** Who waits on each emulator, by its id, to look at its record again. */
  private readonly waiters = new Map<string, Set<() => void>>();

  constructor(
    private readonly emulators: TaskEmulators,
    private readonly devices: ConnectedDevices,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(ConnectedDeviceChanged, ({ deviceId }) => {
      for (const look of this.waiters.get(deviceId) ?? []) look();
    });
  }

  /**
   * Joins the Task's emulator or starts one, and answers it once adb reaches it, it waits for the run
   * environment or it ended, or as it is after `START_WAIT_MS`.
   */
  async startOrJoin(taskId: string, by: DeviceConnector): Promise<ConnectedDevice> {
    const { id } = (await this.emulators.openOf(taskId)) ?? (await this.start(taskId, by));
    const device = await this.settled(id);
    return device.state === "connected" ? this.devices.readAfterAdb(id) : device;
  }

  /** Starts one, or answers the one another call started meanwhile. */
  private async start(taskId: string, by: DeviceConnector): Promise<ConnectedDevice> {
    try {
      return await this.emulators.start(taskId, by);
    } catch (error) {
      if (error instanceof ConnectedDeviceRefused && error.reasons.includes(THE_TASK_HAS_ONE)) {
        const other = await this.emulators.openOf(taskId);
        if (other !== undefined) return other;
      }
      throw error;
    }
  }

  private async settled(id: string): Promise<ConnectedDevice> {
    let look: (() => void) | undefined;
    let waitedLongEnough = false;
    const waiter = () => look?.();
    const waiters = this.waiters.get(id) ?? new Set();
    this.waiters.set(id, waiters.add(waiter));
    const deadline = this.schedule.once(
      "android-emulator-start-wait",
      new Date(this.schedule.now().getTime() + START_WAIT_MS),
      () => {
        waitedLongEnough = true;
        waiter();
        return Promise.resolve();
      },
    );
    try {
      for (;;) {
        // Ready before the read, so a change during it isn't missed.
        const changed = new Promise<void>((resolve) => {
          look = resolve;
        });
        const device = await this.devices.read(id);
        if (waitedLongEnough || !ON_ITS_WAY.has(device.state)) return device;
        await changed;
      }
    } finally {
      deadline.cancel();
      waiters.delete(waiter);
      if (waiters.size === 0) this.waiters.delete(id);
    }
  }
}
