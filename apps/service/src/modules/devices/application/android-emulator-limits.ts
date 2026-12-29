import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import {
  AndroidEmulatorSettingsChanged,
  AndroidEmulatorSettingsRefused,
  emulatorSettingsProblems,
  type AndroidEmulatorSettings,
} from "../domain/android-emulator-settings.js";
import { AndroidEmulatorSettingsStore } from "../ports/android-emulator-settings-store.js";

/** Settings › Office limits' Android emulators at once and Idle time (spec §2.13.1, Defaults). */
@Injectable()
export class AndroidEmulatorLimits {
  constructor(
    private readonly store: AndroidEmulatorSettingsStore,
    private readonly events: EventBus,
  ) {}

  read(): Promise<AndroidEmulatorSettings> {
    return this.store.read();
  }

  /** Saves the settings; refused (AndroidEmulatorSettingsRefused) with every problem. */
  async change(settings: AndroidEmulatorSettings): Promise<AndroidEmulatorSettings> {
    const problems = emulatorSettingsProblems(settings);
    if (problems.length > 0) throw new AndroidEmulatorSettingsRefused(problems);
    await this.store.change(settings);
    await this.events.publish(new AndroidEmulatorSettingsChanged());
    return this.store.read();
  }
}
