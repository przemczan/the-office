import { Injectable } from "@nestjs/common";
import { AppNotReadable, InstalledAppsForTools } from "../../../installed-apps/index.js";
import type { AppReading, OfficeInstalledApp } from "../../domain/installed-app-read.js";
import { ToolCallRefused } from "../../domain/tool-call.js";
import { OfficeInstalledApps } from "../../ports/office-installed-apps.js";

@Injectable()
export class InstalledAppsOfficeInstalledApps extends OfficeInstalledApps {
  constructor(private readonly apps: InstalledAppsForTools) {
    super();
  }

  list(): Promise<readonly OfficeInstalledApp[]> {
    return this.apps.list();
  }

  async read(
    appId: string,
    reading: AppReading,
    tool: { readonly id: string; readonly name: string },
  ): Promise<object> {
    try {
      return await this.apps[reading](appId, tool);
    } catch (error) {
      if (error instanceof AppNotReadable) {
        throw new ToolCallRefused("not-available", error.message);
      }
      throw error;
    }
  }
}
