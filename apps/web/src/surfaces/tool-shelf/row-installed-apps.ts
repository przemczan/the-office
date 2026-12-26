import {
  shelfToolAccessEntry,
  type LookOperation,
  type ServerInstalledApp,
  type ShelfToolAccess,
  type ShelfToolAccessKey,
} from "@the-office/contracts";

export function takesInstalledApps(key: ShelfToolAccessKey): boolean {
  return shelfToolAccessEntry(key).ownChoice === "installed-apps";
}

/** What a row's own choice says: "2 Installed apps". */
export function pickedAppsWords(picked: readonly string[]): string {
  if (picked.length === 0) return "No Installed app yet";
  return picked.length === 1 ? "1 Installed app" : `${picked.length} Installed apps`;
}

/** The window's name, after what its row reads. */
export function pickingAppsTitle(key: ShelfToolAccessKey): string {
  return `Installed apps whose ${readingOfRow(key)} it may read`;
}

/**
 * The rows with only the apps still in The Office: one removed since stays in what was picked, but
 * no tool can read it any more.
 */
export function withAppsThere(
  rows: readonly ShelfToolAccess[],
  apps: readonly Pick<ServerInstalledApp, "id">[],
): readonly ShelfToolAccess[] {
  const there = new Set(apps.map(({ id }) => id));
  return rows.map((row) =>
    row.installedApps === null
      ? row
      : { ...row, installedApps: row.installedApps.filter((id) => there.has(id)) },
  );
}

/** Said of an app Agents may not read themselves, as the tool's log would show it to them. */
export function closedToAgentsWords(
  key: ShelfToolAccessKey,
  { permissions }: Pick<ServerInstalledApp, "permissions">,
): string | undefined {
  const reading = readingOfRow(key);
  if (permissions[reading] !== "off") return undefined;
  const what = reading === "logs" ? "these logs" : "this status";
  return `Agents may not read ${what}. What this tool reads, they can find in its log.`;
}

function readingOfRow(key: ShelfToolAccessKey): LookOperation {
  return key === "read-installed-app-logs" ? "logs" : "status";
}
