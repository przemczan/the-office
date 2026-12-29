import type { AndroidEmulatorSettings } from "../domain/android-emulator-settings.js";

/** Android emulators at once and their Idle time, the defaults until Settings saves others. */
export abstract class AndroidEmulatorSettingsStore {
  abstract read(): Promise<AndroidEmulatorSettings>;

  abstract change(settings: AndroidEmulatorSettings): Promise<void>;
}
