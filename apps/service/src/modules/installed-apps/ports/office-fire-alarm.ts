/** The fire alarm, which refuses every new operation on a Server (spec §2.8). */
export abstract class OfficeFireAlarm {
  abstract isOn(): Promise<boolean>;

  /** Told when it is sounded to stop everything as soon as possible, not after what runs. */
  abstract onSoundedAsap(listener: () => void): void;
}
