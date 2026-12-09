import { Controller, Get } from "@nestjs/common";
import type { FilesSpaceSettings } from "@the-office/contracts";
import { FilesSpaceOfficeSettings } from "../../application/files-space-office-settings.js";

/**
 * Settings › Files spaces' Upload size limit and Bin period, read here; their change is an Office
 * action (`SET_FILES_SPACE_SETTINGS_ACTION`, routed by `FilesSpaceOfficeActionsController`).
 */
@Controller("settings/files-spaces")
export class FilesSpaceSettingsController {
  constructor(private readonly settings: FilesSpaceOfficeSettings) {}

  @Get()
  async read(): Promise<FilesSpaceSettings> {
    const { uploadSizeLimit, binPeriodDays } = await this.settings.read();
    return { uploadSizeLimit, binPeriodDays };
  }
}
