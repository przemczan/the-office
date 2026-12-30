import { Controller, Get } from "@nestjs/common";
import type { DrawnPartsSetting } from "@the-office/contracts";
import { DrawnPartsSettingService } from "../../application/drawn-parts-setting.js";

/** Settings › Office instructions: whether people may answer with drawn parts in chats. */
@Controller("settings/drawn-parts")
export class DrawnPartsSettingController {
  constructor(private readonly setting: DrawnPartsSettingService) {}

  @Get()
  async read(): Promise<DrawnPartsSetting> {
    return { drawnParts: await this.setting.isOn() };
  }
}
