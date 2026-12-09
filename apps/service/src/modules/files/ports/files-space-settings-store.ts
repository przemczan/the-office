import type { FilesSpaceSettings } from "../domain/files-space-settings.js";

/** The Upload size limit and the Bin period, the defaults until Settings saves others. */
export abstract class FilesSpaceSettingsStore {
  abstract read(): Promise<FilesSpaceSettings>;

  abstract save(settings: FilesSpaceSettings): Promise<void>;
}
