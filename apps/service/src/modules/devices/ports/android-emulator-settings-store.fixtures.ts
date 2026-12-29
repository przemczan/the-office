import {
  DEFAULT_ANDROID_EMULATOR_SETTINGS,
  type AndroidEmulatorSettings,
} from "../domain/android-emulator-settings.js";
import { AndroidEmulatorSettingsStore } from "./android-emulator-settings-store.js";

export class AndroidEmulatorSettingsForTests extends AndroidEmulatorSettingsStore {
  settings: AndroidEmulatorSettings = DEFAULT_ANDROID_EMULATOR_SETTINGS;

  read(): Promise<AndroidEmulatorSettings> {
    return Promise.resolve(this.settings);
  }

  change(settings: AndroidEmulatorSettings): Promise<void> {
    this.settings = settings;
    return Promise.resolve();
  }
}
