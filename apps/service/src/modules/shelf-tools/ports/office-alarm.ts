/** The fire alarm (spec §2.8), as background runs go by it. */
export abstract class OfficeAlarm {
  /** Whether it is on, whichever way it was sounded. */
  abstract isOn(): Promise<boolean>;
}
