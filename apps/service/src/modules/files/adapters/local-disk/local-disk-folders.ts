import { mkdir, realpath, stat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import type { OfficeDataDirectory } from "../../../../platform/office-data/office-data-directory.js";
import { FilesSpaceRefused } from "../../domain/files-space-refused.js";
import { StorageFailure } from "../../domain/storage-failure.js";
import { errorCode, storageFailureOf } from "./local-disk-failures.js";

/**
 * Where a local-disk Files space's root folder is (spec §2.17, "Local disk"): by default
 * `<office-data>/files/<files space id>/`, named by its id so renaming the Files space never moves
 * its files, and made as the Files space is added; else the folder the user named, resolved through
 * its symbolic links, so two names of one folder are judged as one.
 */
export class LocalDiskFolders {
  constructor(private readonly officeData: OfficeDataDirectory) {}

  /** The default folder's path, as given. */
  defaultFolder(filesSpaceId: string): string {
    return join(this.officeData.folder("files"), filesSpaceId);
  }

  /**
   * The default folder resolved through its symbolic links; one not made yet, as a Files space is
   * being added, is placed in the resolved `files/` folder.
   */
  async locatedDefaultFolder(filesSpaceId: string): Promise<string> {
    try {
      return await realpath(this.defaultFolder(filesSpaceId));
    } catch {
      return join(await this.resolved(this.officeData.folder("files")), filesSpaceId);
    }
  }

  /** Makes the default folder, and `files/` where it isn't yet. */
  async makeDefaultFolder(filesSpaceId: string): Promise<void> {
    try {
      await mkdir(this.defaultFolder(filesSpaceId), { recursive: true });
    } catch (error) {
      throw storageFailureOf(error);
    }
  }

  /**
   * A named folder, resolved, for adding a Files space or changing its storage: refused when it
   * isn't there or isn't a folder. One not named from the computer's root is answered as given,
   * for the place rule to refuse in its own words.
   */
  async locatedFolder(folder: string): Promise<string> {
    if (!isAbsolute(folder)) return folder;
    try {
      const resolved = await realpath(folder);
      if (!(await stat(resolved)).isDirectory()) {
        throw new FilesSpaceRefused([`${folder} is a file, not a folder.`]);
      }
      return resolved;
    } catch (error) {
      if (error instanceof FilesSpaceRefused) throw error;
      if (errorCode(error) === "ENOENT" || errorCode(error) === "ENOTDIR") {
        // The Office never makes a named root folder (spec §2.17, "Connection check").
        throw new FilesSpaceRefused([
          `The root folder ${folder} doesn't exist on this computer. Create it there first.`,
        ]);
      }
      throw new FilesSpaceRefused([`The folder ${folder} can't be read: ${errorMessage(error)}`]);
    }
  }

  /**
   * A root folder, resolved, to open the Files space's storage on: one that has gone, such as an
   * unmounted disk, fails as unreachable, which marks the Files space Unreachable.
   */
  async openedFolder(folder: string): Promise<string> {
    try {
      return await realpath(folder);
    } catch (error) {
      if (errorCode(error) === "ENOENT") {
        throw new StorageFailure("unreachable", `The folder ${folder} isn't there.`);
      }
      throw storageFailureOf(error);
    }
  }

  /** A folder of this computer resolved through its symbolic links; as given when it isn't there. */
  async resolved(folder: string): Promise<string> {
    try {
      return await realpath(folder);
    } catch {
      return folder;
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
