import type { AppReading, OfficeInstalledApp } from "../domain/installed-app-read.js";

/** The Installed apps of The Office, with nothing of their Servers, which stay behind this port. */
export abstract class OfficeInstalledApps {
  abstract list(): Promise<readonly OfficeInstalledApp[]>;

  /**
   * What the app's Status or Logs printed, masked, read at most once every 5 minutes for the tool.
   * Throws `ToolCallRefused` with `not-available` for an app that can't be read.
   */
  abstract read(
    appId: string,
    reading: AppReading,
    tool: { readonly id: string; readonly name: string },
  ): Promise<object>;
}
