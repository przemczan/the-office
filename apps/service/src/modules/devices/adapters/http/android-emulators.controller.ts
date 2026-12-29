import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, UseFilters } from "@nestjs/common";
import type {
  AndroidEmulatorWorkstation,
  ConnectedDevice as ConnectedDeviceResponse,
} from "@the-office/contracts";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { TaskEmulators } from "../../application/task-emulators.js";
import { DeviceRefusalsFilter } from "./device-refusals.filter.js";
import { deviceResponse } from "./devices.controller.js";

/**
 * The Android emulators of Tasks (spec §2.13.1): what the workstation has to run one, starting one
 * for a Task and shutting one down, by any signed-in user. A Task's are listed with its devices.
 */
@Controller()
@UseFilters(DeviceRefusalsFilter)
export class AndroidEmulatorsController {
  constructor(private readonly emulators: TaskEmulators) {}

  @Get("android-emulators/workstation")
  async workstation(): Promise<AndroidEmulatorWorkstation> {
    const workstation = await this.emulators.workstation();
    return "missing" in workstation
      ? { version: null, missing: workstation.missing }
      : { version: workstation.version.name, missing: null };
  }

  @Post("tasks/:taskId/emulator")
  async start(
    @Param("taskId", ParseUUIDPipe) taskId: string,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ConnectedDeviceResponse> {
    return deviceResponse(await this.emulators.start(taskId, userOf(signedIn)));
  }

  @Post("emulators/:id/shut-down")
  @HttpCode(200)
  async shutDown(
    @Param("id", ParseUUIDPipe) id: string,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ConnectedDeviceResponse> {
    return deviceResponse(await this.emulators.shutDown(id, userOf(signedIn)));
  }
}
