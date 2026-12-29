import { Injectable } from "@nestjs/common";
import { isEmulator, shutsDownAt } from "../domain/android-emulator.js";
import type { ConnectedDevice } from "../domain/connected-device.js";
import { byTurn, whatTheLineWaitsFor, type TurnWaitsFor } from "../domain/emulator-turns.js";
import { AndroidEmulators } from "../ports/android-emulators.js";
import { ConnectedDeviceRepository } from "../ports/connected-device-repository.js";
import { DeviceTasks } from "../ports/device-tasks.js";
import { OfficeFireAlarm } from "../ports/office-fire-alarm.js";
import { AndroidEmulatorLimits } from "./android-emulator-limits.js";
import { RecordingsGoingOn } from "./recordings-going-on.js";

/** The emulators of The Office now: those that take a place, and the line behind them. */
export interface LineNow {
  readonly running: readonly ConnectedDevice[];
  /** The first is the next to start. */
  readonly waiting: readonly ConnectedDevice[];
  /** Undefined when the first may start, or nobody waits. */
  readonly waitsFor: TurnWaitsFor | undefined;
}

/** `TurnWaitsFor` as the user reads it: with the Tasks whose emulators take every place. */
export type TurnWaitsForInWords =
  | Exclude<TurnWaitsFor, { readonly kind: "emulators" }>
  | {
      readonly kind: "emulators";
      readonly tasks: readonly { readonly id: string; readonly title: string }[];
    };

export interface TurnOfEmulator {
  /** From 1. */
  readonly place: number;
  /** Null for the moment its turn is being given. */
  readonly waitsFor: TurnWaitsForInWords | null;
}

/** What is worked out for an open emulator as it is read, besides its record. */
export interface EmulatorNow {
  readonly shutsDownAt: Date | undefined;
  /** Undefined unless it waits for a turn. */
  readonly turn: TurnOfEmulator | undefined;
  /** Undefined unless its screen is being recorded. */
  readonly recordingSince: Date | undefined;
}

/**
 * The line for an Android emulator (spec §2.13.1, "A turn"), read from the open records each time:
 * who waits, in which place and for what. `TaskEmulators` gives the turns.
 */
@Injectable()
export class EmulatorLine {
  constructor(
    private readonly repository: ConnectedDeviceRepository,
    private readonly tasks: DeviceTasks,
    private readonly limits: AndroidEmulatorLimits,
    private readonly emulators: AndroidEmulators,
    private readonly fireAlarm: OfficeFireAlarm,
    private readonly recordings: RecordingsGoingOn,
  ) {}

  /** The line now; `onTheirWayOut` are emulators whose records may have ended before their processes. */
  async read(onTheirWayOut: Iterable<string> = []): Promise<LineNow> {
    const open = (await this.repository.allOpen()).filter(isEmulator).toSorted(byTurn);
    const waiting = open.filter(({ state }) => state === "waiting-for-turn");
    const running = open.filter(({ state }) => state !== "waiting-for-turn");
    if (waiting.length === 0) return { running, waiting, waitsFor: undefined };
    const [fireAlarmOn, { emulatorsAtOnce }, room] = await Promise.all([
      this.fireAlarm.isOn(),
      this.limits.read(),
      this.emulators.room(),
    ]);
    const waitsFor = whatTheLineWaitsFor({
      fireAlarmOn,
      running: new Set([...running.map(({ id }) => id), ...onTheirWayOut]).size,
      starting: running.filter(({ state }) => state === "starting").length,
      atOnce: emulatorsAtOnce,
      room,
    });
    return { running, waiting, waitsFor };
  }

  /** How many count toward Android emulators at once, and how many wait. */
  async inUse(): Promise<{ readonly inUse: number; readonly waiting: number }> {
    const { running, waiting } = await this.read();
    return { inUse: running.length, waiting: waiting.length };
  }

  /** What is worked out for each open emulator among the devices, by its id. */
  async nowOf(devices: readonly ConnectedDevice[]): Promise<ReadonlyMap<string, EmulatorNow>> {
    const open = devices.filter((device) => isEmulator(device) && device.state !== "disconnected");
    if (open.length === 0) return new Map();
    const { idleMinutes } = await this.limits.read();
    const turns = open.some(({ state }) => state === "waiting-for-turn")
      ? await this.turns()
      : new Map<string, TurnOfEmulator>();
    return new Map(
      open.map((device) => [
        device.id,
        {
          shutsDownAt: shutsDownAt(device, idleMinutes),
          turn: turns.get(device.id),
          recordingSince: this.recordings.sinceOf(device.id),
        },
      ]),
    );
  }

  private async turns(): Promise<ReadonlyMap<string, TurnOfEmulator>> {
    const { running, waiting, waitsFor } = await this.read();
    if (waiting.length === 0) return new Map();
    const inWords =
      waitsFor?.kind === "emulators"
        ? { kind: waitsFor.kind, tasks: await this.tasksOf(running) }
        : (waitsFor ?? null);
    return new Map(waiting.map(({ id }, index) => [id, { place: index + 1, waitsFor: inWords }]));
  }

  private tasksOf(
    emulators: readonly ConnectedDevice[],
  ): Promise<readonly { readonly id: string; readonly title: string }[]> {
    return Promise.all(
      emulators
        .flatMap(({ taskId }) => taskId ?? [])
        .map(async (id) => ({ id, title: (await this.tasks.find(id))?.title ?? id })),
    );
  }
}
