import { join } from "node:path";
import type { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";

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
): ServerKeyFiles {
  const folder = join(officeData.folder("server-keys"), installedAppId);
  return { folder, privateKey: join(folder, "key"), knownHosts: join(folder, "known_hosts") };
}
