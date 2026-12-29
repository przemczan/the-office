import { Injectable } from "@nestjs/common";
import type { ConnectedDeviceKind, ConnectedDeviceState } from "../domain/connected-device.js";
import { ConnectedDeviceRepository } from "../ports/connected-device-repository.js";
import { EmulatorLine, type TurnOfEmulator } from "./emulator-line.js";

/** A Task's device not Disconnected, as Activity lists it. */
export interface OpenDevice {
  readonly id: string;
  readonly taskId: string;
  readonly projectId: string;
  readonly kind: ConnectedDeviceKind;
  readonly name: string;
  readonly state: ConnectedDeviceState;
  /** When an Android emulator entered its state; when any other device was connected. */
  readonly since: Date;
  /** Null unless it is an Android emulator Waiting for a turn. */
  readonly turn: TurnOfEmulator | null;
}

/** The devices of Tasks across The Office; a run's hold shows as its run instead. */
@Injectable()
export class OpenDevices {
  constructor(
    private readonly repository: ConnectedDeviceRepository,
    private readonly line: EmulatorLine,
  ) {}

  async open(): Promise<readonly OpenDevice[]> {
    const devices = await this.repository.allOpen();
    const now = await this.line.nowOf(devices);
    return devices.flatMap(({ id, taskId, projectId, kind, name, state, connectedAt, emulator }) =>
      taskId === null
        ? []
        : {
            id,
            taskId,
            projectId,
            kind,
            name,
            state,
            since: emulator?.stateSince ?? connectedAt,
            turn: now.get(id)?.turn ?? null,
          },
    );
  }
}
