import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseFilters,
} from "@nestjs/common";
import {
  connectDeviceSchema,
  pairWirelessDeviceSchema,
  type ConnectDevice,
  type ConnectedDevice as ConnectedDeviceResponse,
  type ConnectedDeviceList,
  type EmulatorTurn,
  type PairWirelessDevice,
} from "@the-office/contracts";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { ConnectedDevices } from "../../application/connected-devices.js";
import {
  EmulatorLine,
  type EmulatorNow,
  type TurnOfEmulator,
} from "../../application/emulator-line.js";
import { noticesOf, type ConnectedDevice } from "../../domain/connected-device.js";
import { DeviceRefusalsFilter } from "./device-refusals.filter.js";

/**
 * A Task's Connected devices (spec §2.13): list, connect, pair over wireless debugging and
 * disconnect, by any signed-in user. A pairing's code is in no response and no log line.
 */
@Controller()
@UseFilters(DeviceRefusalsFilter)
export class DevicesController {
  constructor(
    private readonly devices: ConnectedDevices,
    private readonly line: EmulatorLine,
  ) {}

  @Get("tasks/:taskId/devices")
  async list(@Param("taskId", ParseUUIDPipe) taskId: string): Promise<ConnectedDeviceList> {
    const devices = await this.devices.list(taskId);
    const now = await this.line.nowOf(devices);
    return { devices: devices.map((device) => deviceResponse(device, now.get(device.id))) };
  }

  @Post("tasks/:taskId/devices")
  async connect(
    @Param("taskId", ParseUUIDPipe) taskId: string,
    @Body(new ContractPipe(connectDeviceSchema)) given: ConnectDevice,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ConnectedDeviceResponse> {
    return deviceResponse(await this.devices.connect(taskId, given, userOf(signedIn)));
  }

  @Post("tasks/:taskId/devices/wireless")
  async pair(
    @Param("taskId", ParseUUIDPipe) taskId: string,
    @Body(new ContractPipe(pairWirelessDeviceSchema)) given: PairWirelessDevice,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ConnectedDeviceResponse> {
    return deviceResponse(await this.devices.pair(taskId, given, userOf(signedIn)));
  }

  @Post("devices/:id/disconnect")
  @HttpCode(200)
  async disconnect(
    @Param("id", ParseUUIDPipe) id: string,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ConnectedDeviceResponse> {
    return deviceResponse(await this.devices.disconnect(id, "by-user", userOf(signedIn)));
  }
}

/** `now` is what an open Android emulator's record doesn't say: its turn, and when it is shut down. */
export function deviceResponse(
  device: ConnectedDevice,
  now?: EmulatorNow,
): ConnectedDeviceResponse {
  return {
    id: device.id,
    taskId: device.taskId,
    projectDeviceId: device.projectDeviceId,
    kind: device.kind,
    name: device.name,
    state: device.state,
    disconnectedBecause: device.disconnectedBecause,
    disconnectedBy: device.disconnectedBy && { ...device.disconnectedBy },
    problem: device.problem,
    endpoint: device.endpoint,
    rfc2217Url: device.rfc2217Url,
    baudRate: device.baudRate,
    roundTripMs: device.roundTripMs,
    notices: noticesOf(device),
    emulator: device.emulator && {
      bootedAt: device.emulator.bootedAt?.toISOString() ?? null,
      usedAt: device.emulator.usedAt?.toISOString() ?? null,
      shutsDownAt: now?.shutsDownAt?.toISOString() ?? null,
      turn: now?.turn === undefined ? null : turnResponse(now.turn),
      recordingSince: now?.recordingSince?.toISOString() ?? null,
    },
    connectedBy: { ...device.connectedBy },
    connectedAt: device.connectedAt.toISOString(),
    disconnectedAt: device.disconnectedAt?.toISOString() ?? null,
  };
}

export function turnResponse({ place, waitsFor }: TurnOfEmulator): EmulatorTurn {
  if (waitsFor?.kind !== "emulators") return { place, waitsFor: waitsFor && { ...waitsFor } };
  return {
    place,
    waitsFor: { kind: waitsFor.kind, tasks: waitsFor.tasks.map((task) => ({ ...task })) },
  };
}
