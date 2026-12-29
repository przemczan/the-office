import { Controller, Get } from "@nestjs/common";
import type { AndroidEmulatorSettings } from "@the-office/contracts";
import { AndroidEmulatorLimits } from "../../application/android-emulator-limits.js";

/**
 * Settings › Office limits' Android emulators at once and Idle time, read here; their change is an
 * Office action (`SET_ANDROID_EMULATOR_SETTINGS_ACTION`, routed by
 * `AndroidEmulatorSettingsOfficeActionsController`).
 */
@Controller("settings/android-emulators")
export class AndroidEmulatorSettingsController {
  constructor(private readonly limits: AndroidEmulatorLimits) {}

  @Get()
  read(): Promise<AndroidEmulatorSettings> {
    return this.limits.read();
  }
}
