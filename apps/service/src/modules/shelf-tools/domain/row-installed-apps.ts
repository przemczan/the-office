import {
  SHELF_TOOL_ACCESS_KEYS,
  shelfToolAccessEntry,
} from "@the-office/contracts/shelf-tool-access-list";
import type { AppReading } from "./installed-app-read.js";
import { ShelfToolRefused } from "./shelf-tool-refused.js";
import type { AccessKey, ToolAccess } from "./tool-access.js";

/**
 * The Installed apps a user picked for each row that is allowed and takes them, by their ids (spec
 * §2.19.1, "Installed apps"); one left out has none picked. Every app at once can't be picked.
 */
export type ToolInstalledApps = Readonly<Partial<Record<AccessKey, readonly string[]>>>;

/** The row each reading of an app needs. */
export const ROW_OF_READING = {
  status: "read-installed-app-status",
  logs: "read-installed-app-logs",
} as const satisfies Readonly<Record<AppReading, AccessKey>>;

export const APP_READINGS = Object.keys(ROW_OF_READING) as readonly AppReading[];

/** The rows a user picks Installed apps for. */
export const ROWS_WITH_INSTALLED_APPS = SHELF_TOOL_ACCESS_KEYS.filter(
  (key) => shelfToolAccessEntry(key).ownChoice === "installed-apps",
);

/** The Installed apps with one row's picked. */
export function withRowInstalledApps(
  installedApps: ToolInstalledApps,
  access: ToolAccess,
  key: AccessKey,
  picked: readonly string[],
): ToolInstalledApps {
  if (!ROWS_WITH_INSTALLED_APPS.includes(key)) {
    throw new ShelfToolRefused([`Installed apps aren't picked for "${key}".`]);
  }
  if (access[key] === undefined) {
    throw new ShelfToolRefused([`"${key}" is Off, so it has no Installed apps. Allow it first.`]);
  }
  return { ...installedApps, [key]: [...new Set(picked)] };
}

/** The Installed apps of the rows still allowed: a row allowed again later starts with none. */
export function installedAppsOfAllowed(
  installedApps: ToolInstalledApps,
  access: ToolAccess,
): ToolInstalledApps {
  return Object.fromEntries(
    ROWS_WITH_INSTALLED_APPS.flatMap((key) =>
      installedApps[key] === undefined || access[key] === undefined
        ? []
        : [[key, installedApps[key]]],
    ),
  );
}

/** Which readings of the app the tool is allowed. */
export function readingsOfApp(
  { access, installedApps }: { access: ToolAccess; installedApps: ToolInstalledApps },
  appId: string,
): Readonly<Record<AppReading, boolean>> {
  const may = (reading: AppReading): boolean => {
    const key = ROW_OF_READING[reading];
    return access[key] === "allowed" && (installedApps[key]?.includes(appId) ?? false);
  };
  return { status: may("status"), logs: may("logs") };
}
