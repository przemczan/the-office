import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseFilters,
} from "@nestjs/common";
import type {
  AndroidEmulatorsInUse,
  AndroidEmulatorWorkstation,
  ConnectedDevice as ConnectedDeviceResponse,
} from "@the-office/contracts";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { EmulatorLine } from "../../application/emulator-line.js";
import { TaskEmulators } from "../../application/task-emulators.js";
import type { ConnectedDevice } from "../../domain/connected-device.js";
import { DeviceRefusalsFilter } from "./device-refusals.filter.js";
import { deviceResponse } from "./devices.controller.js";

/**
 * The Android emulators of Tasks (spec §2.13.1): what the workstation has to run one, how many run
 * and wait, starting one for a Task and shutting one down, by any signed-in user. A Task's are
 * listed with its devices.
 */
@Controller()
@UseFilters(DeviceRefusalsFilter)
export class AndroidEmulatorsController {
  constructor(
    private readonly emulators: TaskEmulators,
    private readonly line: EmulatorLine,
  ) {}

  @Get("android-emulators/workstation")
  async workstation(@Query("projectId") projectId?: string): Promise<AndroidEmulatorWorkstation> {
    const { workstation, next, memoryGb } = await this.emulators.workstation(projectId);
    return {
      version: "version" in next ? next.version.name : null,
      missing: "missing" in next ? next.missing : null,
      versions: workstation.versions.map(({ name }) => name),
      checks: workstation.checks.map((check) => ({ ...check })),
      memoryGb,
    };
  }

  @Get("android-emulators/in-use")
  inUse(): Promise<AndroidEmulatorsInUse> {
    return this.line.inUse();
  }

  @Post("tasks/:taskId/emulator")
  async start(
    @Param("taskId", ParseUUIDPipe) taskId: string,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ConnectedDeviceResponse> {
    return this.response(await this.emulators.start(taskId, userOf(signedIn)));
  }

  @Post("emulators/:id/shut-down")
  @HttpCode(200)
  async shutDown(
    @Param("id", ParseUUIDPipe) id: string,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ConnectedDeviceResponse> {
    return this.response(await this.emulators.shutDown(id, userOf(signedIn)));
  }

  private async response(device: ConnectedDevice): Promise<ConnectedDeviceResponse> {
    return deviceResponse(device, (await this.line.nowOf([device])).get(device.id));
  }
}
