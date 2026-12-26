/** The Office's fire alarm (spec 2.8), as it holds Experiments. */
export abstract class ExperimentFireAlarm {
  /** Whether it is on, whichever the way. */
  abstract isOn(): Promise<boolean>;
  /**
   * Sounded under Safe pause ASAP, which stops a scoring at once, and the Agent as its turn ends or
   * at `hardStopAt`.
   */
  abstract onSoundedAsap(listener: (hardStopAt: Date) => void): void;
  abstract onAllClear(listener: () => void): void;
}
