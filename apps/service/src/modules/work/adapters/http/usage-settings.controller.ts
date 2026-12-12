import { Controller, Get } from "@nestjs/common";
import type {
  UsageSettings as UsageSettingsResponse,
  UsageToday as UsageTodayResponse,
} from "@the-office/contracts";
import { DailyCaps } from "../../application/daily-caps.js";
import { OfficeLimits } from "../../application/office-limits.js";
import { toUsageSettingsResponse, toUsageTodayResponse } from "./work-responses.js";

/**
 * Settings › Office limits' Usage: the ticked measures and every engine's caps, and each engine's
 * use today beside its Daily caps, read here; its changes are Office actions, a measure and an
 * engine's caps at a time (`SET_USAGE_MEASURE_ACTION`, `CHANGE_ENGINE_CAPS_ACTION`, routed by
 * `WorkSettingsOfficeActionsController`).
 */
@Controller("settings/usage")
export class UsageSettingsController {
  constructor(
    private readonly limits: OfficeLimits,
    private readonly dailyCaps: DailyCaps,
  ) {}

  @Get()
  async read(): Promise<UsageSettingsResponse> {
    return toUsageSettingsResponse(await this.limits.usageSettings());
  }

  /** One entry per engine of the caps, in their order. */
  @Get("today")
  async today(): Promise<UsageTodayResponse> {
    const { caps } = await this.limits.usageSettings();
    return toUsageTodayResponse(
      await this.dailyCaps.usageToday(caps.map(({ engineId }) => engineId)),
    );
  }
}
