// Servers' words (spec screens/servers.md).

export const ADD_A_SERVER = "Add a Server";
export const NO_SERVER_YET =
  "No Server yet. Add a machine The Office can reach over ssh, then add it to a Project.";
export const OPEN_A_SERVER = "Open a Server from the list, or add one";
export const REACHED_OVER_SSH =
  "A Server is a machine The Office reaches over ssh. Adding one lets nothing in: The Office signs in only as an Installed app, once you run its setup.";
export const NO_INSTALLED_APP_HERE = "No Installed app is on it. Add one on its Project's page.";
export const CONNECTING = "Connecting to it…";

/** Why a Server can't be removed while Installed apps are on it, naming each with its Project. */
export function appsOnItWords(apps: readonly string[]): string | undefined {
  if (apps.length === 0) return undefined;
  return apps.length === 1
    ? `1 Installed app is on it: ${apps[0]}. Remove it first.`
    : `${apps.length} Installed apps are on it: ${apps.join("; ")}. Remove them first.`;
}
