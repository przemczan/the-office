import { Injectable } from "@nestjs/common";
import { ownerOnlyFolder, restrictExistingToOwner } from "../files/owner-only-files.js";
import { telemetryFilePath } from "../telemetry/telemetry-file.js";
import { OfficeDataDirectory } from "./office-data-directory.js";

/**
 * The folders of the Office data directory whose files are all owner-only (spec §6, "Owner-only
 * files"): the engines' accounts and sign-ins, and the sessions' MCP configs, channels and
 * conversations. The identity folder restricts itself as it is first used.
 */
const OWNER_ONLY_FOLDERS = ["engines", "sessions"] as const;

/**
 * Makes the data directory's secrets owner-only as the service starts, those an earlier release
 * left to the data directory's access list on Windows too. The folders are made when missing, so
 * on Windows what goes in them later starts owner-only. Again on every start, which finds them so.
 */
@Injectable()
export class OwnerOnlyOfficeData {
  constructor(private readonly officeData: OfficeDataDirectory) {}

  async restrict(): Promise<void> {
    for (const folder of OWNER_ONLY_FOLDERS) await ownerOnlyFolder(this.officeData.folder(folder));
    await restrictExistingToOwner(telemetryFilePath(this.officeData.path), "file");
  }
}
