import { Injectable } from "@nestjs/common";
import { reasonForTools, textForTools } from "../domain/agents-text.js";
import { InstalledAppNotFound, InstalledAppRefused } from "../domain/installed-app-refused.js";
import type { InstalledAppMark } from "../domain/installed-app.js";
import type { LookOperation } from "../domain/operations.js";
import { permissionFor } from "../domain/permissions.js";
import type { ReadingTool, RunEnding } from "../domain/record.js";
import { readStatus, type Health } from "../domain/status-reading.js";
import { InstalledAppReadings } from "./installed-app-readings.js";
import { InstalledApps, type AppOnServer } from "./installed-apps.js";

/** An Installed app as the Tool shelf knows it: nothing of its Server. */
export interface AppForTools {
  readonly id: string;
  /** Without its Server's address, which it may be named by. */
  readonly name: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly mark: InstalledAppMark;
  /** Whether Agents read it with nobody asked first. */
  readonly openToAgents: Readonly<Record<LookOperation, boolean>>;
}

/** A run of Status or Logs as a tool may read it. */
export interface ReadingForTool {
  readonly readAt: Date;
  readonly ending: RunEnding | null;
  /** Why it didn't start or finish. */
  readonly reason: string | null;
  /** What the command printed, masked; null when it never ran. */
  readonly output: string | null;
}

export interface StatusForTool extends ReadingForTool {
  readonly version: string | null;
  readonly health: Health;
}

/** Why a tool gets no reading at all, in words it may show. */
export class AppNotReadable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AppNotReadable";
  }
}

/**
 * The Installed apps for the Tool shelf, which checks what a tool may read (spec §2.19.1, "Installed
 * apps"). Nothing here tells a Server's address, account or key.
 */
@Injectable()
export class InstalledAppsForTools {
  constructor(
    private readonly apps: InstalledApps,
    private readonly readings: InstalledAppReadings,
  ) {}

  async list(): Promise<readonly AppForTools[]> {
    const found = await this.apps.listEverywhere();
    return found.map(({ app, server, projectName }) => ({
      id: app.id,
      name: textForTools(app.name, app, server),
      projectId: app.projectId,
      projectName,
      mark: app.mark,
      openToAgents: {
        status: permissionFor(app.permissions, "status") === "allowed",
        logs: permissionFor(app.permissions, "logs") === "allowed",
      },
    }));
  }

  async status(id: string, tool: ReadingTool): Promise<StatusForTool> {
    const { found, entry } = await this.read(id, "status", tool);
    const { output, exitCode } = entry;
    const read =
      output === null || exitCode === null
        ? { version: null, health: "not-known" as const }
        : readStatus(output, exitCode, found.app.statusFields);
    const { app, server } = found;
    return {
      ...forTool(entry, found),
      version: read.version && textForTools(read.version, app, server),
      health: read.health,
    };
  }

  async logs(id: string, tool: ReadingTool): Promise<ReadingForTool> {
    const { found, entry } = await this.read(id, "logs", tool);
    return forTool(entry, found);
  }

  private async read(id: string, operation: LookOperation, tool: ReadingTool) {
    const found = await this.found(id);
    try {
      const entry = await this.readings.readForTool(id, operation, tool);
      return { found, entry };
    } catch (error) {
      if (error instanceof InstalledAppNotFound) throw gone();
      if (!(error instanceof InstalledAppRefused)) throw error;
      throw new AppNotReadable(reasonForTools(error.reasons.join(" "), found.app, found.server));
    }
  }

  private async found(id: string): Promise<AppOnServer> {
    try {
      return await this.apps.get(id);
    } catch (error) {
      if (error instanceof InstalledAppNotFound) throw gone();
      throw error;
    }
  }
}

function gone(): AppNotReadable {
  return new AppNotReadable("This Installed app isn't in The Office any more.");
}

function forTool(
  { at, endedAt, ending, reason, output }: Awaited<ReturnType<InstalledAppReadings["readForTool"]>>,
  { app, server }: AppOnServer,
): ReadingForTool {
  return {
    readAt: endedAt ?? at,
    ending,
    reason: reason && reasonForTools(reason, app, server),
    output: output && textForTools(output, app, server),
  };
}
