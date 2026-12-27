/** How long a reading may keep a tool waiting: under a background run's 60 seconds. */
export const APP_READING_MS = 40_000;

/** What a tool may read of an Installed app: what its Status, or its Logs, printed. */
export type AppReading = "status" | "logs";

/** What a tool reads of the Installed apps picked for it (spec §2.19.1, "Installed apps"). */
export type InstalledAppRead =
  | { readonly call: "installed-apps.list" }
  | { readonly call: "installed-apps.status"; readonly app: string }
  | { readonly call: "installed-apps.logs"; readonly app: string };

/** An Installed app as the shelf knows it: nothing of its Server. */
export interface OfficeInstalledApp {
  readonly id: string;
  readonly name: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly mark: "production" | "test";
  /** Whether Agents read it with nobody asked first. */
  readonly openToAgents: Readonly<Record<AppReading, boolean>>;
}

/** What was read, with the app it is of, which is for the record alone; null for a list. */
export interface InstalledAppAnswer {
  readonly app: Pick<OfficeInstalledApp, "id" | "name" | "projectName"> | null;
  readonly content: object;
}

export function isInstalledAppRead(call: { readonly call: string }): call is InstalledAppRead {
  return call.call.startsWith("installed-apps.");
}
