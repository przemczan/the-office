import { Controller, Get } from "@nestjs/common";
import type { UsageSettings as UsageSettingsResponse } from "@the-office/contracts";
import { OfficeLimits } from "../../application/office-limits.js";
import { toUsageSettingsResponse } from "./work-responses.js";

/**
 * Settings › Office limits' Usage: the ticked measures and every engine's caps, read here; its
 * changes are Office actions, a measure and an engine's caps at a time
 * (`SET_USAGE_MEASURE_ACTION`, `CHANGE_ENGINE_CAPS_ACTION`, routed by
 * `WorkSettingsOfficeActionsController`).
 */
@Controller("settings/usage")
export class UsageSettingsController {
  constructor(private readonly limits: OfficeLimits) {}

  @Get()
  async read(): Promise<UsageSettingsResponse> {
    return toUsageSettingsResponse(await this.limits.usageSettings());
  }
}
