/** The fire alarm, which refuses every new operation on a Server (spec §2.8). */
export abstract class OfficeFireAlarm {
  abstract isOn(): Promise<boolean>;
}
