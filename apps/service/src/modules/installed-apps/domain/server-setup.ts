import { removalBlock } from "./setup-scripts/removal-block.js";
import { setupBlock, type ServerSetup } from "./setup-scripts/setup-block.js";
import { SERVER_PLACES, type ServerPlaces } from "./setup-scripts/shell-text.js";

export { SETUP_VERSION } from "./setup-scripts/guard-scripts.js";
export type { ServerSetup };

const SLUG_LENGTH = 14;

/** Its account's name: `office-<name>-<4 letters or digits>`. */
export function accountFor(name: string, suffix: string): string {
  const slug = name
    .normalize("NFKD")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+/g, "")
    .slice(0, SLUG_LENGTH)
    .replaceAll(/-+$/g, "");
  return `office-${slug || "app"}-${suffix}`;
}

/** The block the user pastes on the Server: it sets the app up there, or brings it up to date. */
export function setupCommandFor(setup: ServerSetup, places: ServerPlaces = SERVER_PLACES): string {
  return setupBlock(setup, places);
}

/** The block that takes the app's setup off the Server. */
export function removalCommandFor(account: string, places: ServerPlaces = SERVER_PLACES): string {
  return removalBlock(account, places);
}
