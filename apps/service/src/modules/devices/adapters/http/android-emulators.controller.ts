import { Controller, Get, Query, UseFilters } from "@nestjs/common";
import type { AndroidEmulatorsInUse, AndroidEmulatorWorkstation } from "@the-office/contracts";
import { EmulatorLine } from "../../application/emulator-line.js";
import { TaskEmulators } from "../../application/task-emulators.js";
import { DeviceRefusalsFilter } from "./device-refusals.filter.js";

/**
 * The Android emulators of Tasks (spec §2.13.1): what the workstation has to run one, and how many
 * run and wait. A Task's are listed with its devices, and started and shut down by Office actions
 * (`AndroidEmulatorOfficeActionsController`).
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
}
