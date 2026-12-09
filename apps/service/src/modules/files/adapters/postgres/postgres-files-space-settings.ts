import { Inject, Injectable } from "@nestjs/common";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import {
  DEFAULT_FILES_SPACE_SETTINGS,
  type FilesSpaceSettings,
} from "../../domain/files-space-settings.js";
import { FilesSpaceSettingsStore } from "../../ports/files-space-settings-store.js";
import { filesSpaceSettings } from "./files.schema.js";

/** The settings' one row (`id = 1`); the defaults while there is none. */
@Injectable()
export class PostgresFilesSpaceSettings extends FilesSpaceSettingsStore {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async read(): Promise<FilesSpaceSettings> {
    const [row] = await this.database.select().from(filesSpaceSettings).limit(1);
    return row === undefined
      ? DEFAULT_FILES_SPACE_SETTINGS
      : { uploadSizeLimit: row.uploadSizeLimit, binPeriodDays: row.binPeriodDays };
  }

  async save(settings: FilesSpaceSettings): Promise<void> {
    const values = {
      uploadSizeLimit: settings.uploadSizeLimit,
      binPeriodDays: settings.binPeriodDays,
    };
    await this.database
      .insert(filesSpaceSettings)
      .values({ id: 1, ...values })
      .onConflictDoUpdate({ target: filesSpaceSettings.id, set: values });
  }
}
