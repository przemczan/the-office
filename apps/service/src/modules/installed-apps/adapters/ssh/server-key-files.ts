import { join } from "node:path";
import type { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";
import type { KeyOf } from "../../ports/server-keys.js";

const KEY_FILES: Readonly<Record<KeyOf, string>> = {
  operations: "key",
  "full-access": "full-access-key",
};

/** One Installed app's folder of the Server keys, `<office-data>/server-keys/<app id>/`. */
export interface ServerKeyFiles {
  readonly folder: string;
  readonly privateKey: string;
  /** Its Server's confirmed host key alone, written as The Office connects. */
  readonly knownHosts: string;
}

export function serverKeyFiles(
  officeData: OfficeDataDirectory,
  installedAppId: string,
  keyOf: KeyOf = "operations",
): ServerKeyFiles {
  const folder = join(officeData.folder("server-keys"), installedAppId);
  return {
    folder,
    privateKey: join(folder, KEY_FILES[keyOf]),
    knownHosts: join(folder, "known_hosts"),
  };
}
