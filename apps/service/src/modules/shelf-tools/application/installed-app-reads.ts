import { Injectable, Optional } from "@nestjs/common";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import {
  APP_READING_MS,
  type AppReading,
  type InstalledAppAnswer,
  type InstalledAppRead,
} from "../domain/installed-app-read.js";
import { readingsOfApp, ROW_OF_READING } from "../domain/row-installed-apps.js";
import type { ShelfTool } from "../domain/shelf-tool.js";
import { mayNotOf } from "../domain/tool-access.js";
import { ToolCallRefused } from "../domain/tool-call.js";
import { OfficeAlarm } from "../ports/office-alarm.js";
import { OfficeInstalledApps } from "../ports/office-installed-apps.js";

/** What tools read of the Installed apps a user picked for them (spec §2.19.1, "Installed apps"). */
@Injectable()
export class InstalledAppReads {
  constructor(
    private readonly apps: OfficeInstalledApps,
    private readonly alarm: OfficeAlarm,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  async answer(tool: ShelfTool, asked: InstalledAppRead): Promise<InstalledAppAnswer> {
    if (asked.call === "installed-apps.list") return this.list(tool);
    return this.read(tool, asked.app, asked.call === "installed-apps.status" ? "status" : "logs");
  }

  /** Those picked for either row; one that is gone from The Office isn't there. */
  private async list(tool: ShelfTool): Promise<InstalledAppAnswer> {
    const allowed = Object.values(ROW_OF_READING).filter((key) => tool.access[key] === "allowed");
    if (allowed.length === 0) throw notAllowed("status");
    refuseUnlessPicked(allowed.flatMap((key) => tool.installedApps[key] ?? []));
    const apps = (await this.apps.list()).flatMap(({ id, name, projectId, projectName, mark }) => {
      const readings = readingsOfApp(tool, id);
      return readings.status || readings.logs
        ? [{ id, name, projectId, projectName, mark, ...readings }]
        : [];
    });
    return { app: null, content: { apps } };
  }

  private async read(
    tool: ShelfTool,
    appId: string,
    reading: AppReading,
  ): Promise<InstalledAppAnswer> {
    const key = ROW_OF_READING[reading];
    if (tool.access[key] !== "allowed") throw notAllowed(reading);
    const picked = tool.installedApps[key] ?? [];
    refuseUnlessPicked(picked);
    if (this.testInstance.on) {
      throw new ToolCallRefused(
        "test-instance",
        "A test instance of The Office (OFFICE_TEST_INSTANCE) doesn't read Installed apps.",
      );
    }
    if (await this.alarm.isOn()) {
      throw new ToolCallRefused(
        "alarm",
        "The fire alarm is on, so no Installed app is read until the all clear.",
      );
    }
    const app = picked.includes(appId)
      ? (await this.apps.list()).find(({ id }) => id === appId)
      : undefined;
    if (!app) {
      throw new ToolCallRefused(
        "not-available",
        "This Installed app isn't among those this tool may read.",
      );
    }
    return {
      app,
      content: await inTime(this.apps.read(appId, reading, { id: tool.id, name: tool.name })),
    };
  }
}

/** What the reading answers; refused once it takes too long, while the reading itself goes on. */
async function inTime(reading: Promise<object>): Promise<object> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new ToolCallRefused(
            "no-answer",
            `The app didn't answer within ${APP_READING_MS / 1000} seconds.`,
          ),
        ),
      APP_READING_MS,
    );
  });
  try {
    return await Promise.race([reading, late]);
  } finally {
    clearTimeout(timer);
  }
}

function notAllowed(reading: AppReading): ToolCallRefused {
  return new ToolCallRefused(
    "not-allowed",
    `This tool may not ${mayNotOf(ROW_OF_READING[reading])}.`,
  );
}

function refuseUnlessPicked(picked: readonly string[]): void {
  if (picked.length > 0) return;
  throw new ToolCallRefused("no-installed-apps", "No Installed app is picked for this yet.");
}
