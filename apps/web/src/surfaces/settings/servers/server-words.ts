// Settings › Servers' words (spec screens/settings.md, "Servers").

export const ADD_A_SERVER = "Add a Server";
export const NO_SERVER_YET =
  "No Server yet. Add a machine The Office can reach over ssh, then add it to a Project.";
export const NO_INSTALLED_APP_HERE = "No Installed app is on it. Add one on its Project's page.";
export const CONNECTING = "Connecting to it…";

/** Why a Server can't be removed while Installed apps are on it, naming each by its Project. */
export function appsOnItWords(apps: readonly string[]): string | undefined {
  const last = apps.at(-1);
  if (last === undefined) return undefined;
  return apps.length === 1
    ? `1 Installed app is on it: ${last}. Remove it first.`
    : `${apps.length} Installed apps are on it: ${apps.slice(0, -1).join(", ")} and ${last}. Remove them first.`;
}
