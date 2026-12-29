import { Inject, Injectable } from "@nestjs/common";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import {
  DEFAULT_ANDROID_EMULATOR_SETTINGS,
  type AndroidEmulatorSettings,
} from "../../domain/android-emulator-settings.js";
import { AndroidEmulatorSettingsStore } from "../../ports/android-emulator-settings-store.js";
import { androidEmulatorSettings } from "./android-emulators.schema.js";

@Injectable()
export class PostgresAndroidEmulatorSettings extends AndroidEmulatorSettingsStore {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  async read(): Promise<AndroidEmulatorSettings> {
    const [row] = await this.database.select().from(androidEmulatorSettings).limit(1);
    return row === undefined
      ? DEFAULT_ANDROID_EMULATOR_SETTINGS
      : { emulatorsAtOnce: row.emulatorsAtOnce, idleMinutes: row.idleMinutes };
  }

  async change({ emulatorsAtOnce, idleMinutes }: AndroidEmulatorSettings): Promise<void> {
    await this.database
      .insert(androidEmulatorSettings)
      .values({ emulatorsAtOnce, idleMinutes })
      .onConflictDoUpdate({
        target: androidEmulatorSettings.id,
        set: { emulatorsAtOnce, idleMinutes },
      });
  }
}
