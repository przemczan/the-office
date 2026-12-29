/** Work's fire alarm (spec §2.8), as a fill of a Shared cache minds it. */
export abstract class FireAlarmSignals {
  /** Whether it is on, whichever the way it was sounded. */
  abstract isOn(): Promise<boolean>;

  abstract onSoundedAsap(listener: () => void): void;

  abstract onAllClear(listener: () => void): void;
}
